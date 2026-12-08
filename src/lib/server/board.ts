import { buildBoard } from "../board";
import type { Board } from "../types";

/* One upstream poller for every visitor. The event lists are about 2 MB each
   with markets included, so the browser gets the trimmed board instead. */

const BASE = "https://api.jup.ag/prediction/v1";
const LIVE_TTL = 10_000;
const SOON_TTL = 60_000;

interface Slot {
  at: number;
  data: unknown[];
  pending: Promise<unknown[]> | null;
}

const slots: Record<string, Slot> = {};
let lastGood: Board | null = null;

async function upstream(path: string): Promise<unknown[]> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUP_API_KEY) headers["x-api-key"] = process.env.JUP_API_KEY;
  const res = await fetch(`${BASE}${path}`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`Jupiter answered ${res.status} for ${path}`);
  const body = (await res.json()) as { data?: unknown[] };
  return Array.isArray(body.data) ? body.data : [];
}

function cached(key: string, ttl: number, path: string): Promise<unknown[]> {
  const slot = (slots[key] ??= { at: 0, data: [], pending: null });
  if (Date.now() - slot.at < ttl) return Promise.resolve(slot.data);
  if (!slot.pending) {
    slot.pending = upstream(path)
      .then((data) => {
        slot.data = data;
        slot.at = Date.now();
        return data;
      })
      .finally(() => {
        slot.pending = null;
      });
  }
  return slot.pending;
}

const list = (filter: string) =>
  `/events?category=sports&filter=${filter}&includeMarkets=true&start=0&end=14`;

/** The current board. Falls back to the last good copy if Jupiter is down. */
export async function getBoard(): Promise<Board> {
  try {
    const [live, soon] = await Promise.all([
      cached("live", LIVE_TTL, list("live")),
      cached("soon", SOON_TTL, list("trending")),
    ]);
    const events = [...live, ...soon];
    const ids = events
      .map((e) => (e as { eventId?: string }).eventId)
      .filter((id): id is string => Boolean(id));
    const unique = [...new Set(ids)];
    const scores = unique.length
      ? await cached(
          `scores:${unique.join(",")}`,
          LIVE_TTL,
          `/events/scores?eventIds=${unique.join(",")}`,
        ).catch(() => [])
      : [];
    const board: Board = {
      matches: buildBoard(events, scores, Math.floor(Date.now() / 1000)),
      fetchedAt: Date.now(),
      stale: false,
    };
    lastGood = board;
    return board;
  } catch (err) {
    if (lastGood) return { ...lastGood, stale: true };
    throw err;
  }
}

/** A market's result straight from Jupiter, used to settle devnet markets. */
export async function jupiterResult(marketId: string): Promise<"yes" | "no" | null> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUP_API_KEY) headers["x-api-key"] = process.env.JUP_API_KEY;
  const res = await fetch(`${BASE}/markets/${marketId}`, { headers, cache: "no-store" });
  if (!res.ok) return null;
  const body = (await res.json()) as { result?: string | null };
  return body.result === "yes" || body.result === "no" ? body.result : null;
}
