import { buildBoard } from "./board";
import type { Board } from "./types";

/* The match board, built from Jupiter's event lists. The server keeps one
   copy for every visitor; a statically hosted build keeps one in the browser. */

const BASE = "https://api.jup.ag/prediction/v1";
const SOON_TTL = 60_000;

interface Slot {
  at: number;
  data: unknown[];
  pending: Promise<unknown[]> | null;
}

const list = (filter: string) =>
  `/events?category=sports&filter=${filter}&includeMarkets=true&start=0&end=14`;

/** A cached reader of the board. `headers` adds the API key where there is one. */
export function boardSource(headers: () => Record<string, string>, liveTtl = 10_000) {
  const slots: Record<string, Slot> = {};
  let lastGood: Board | null = null;

  async function upstream(path: string): Promise<unknown[]> {
    const res = await fetch(`${BASE}${path}`, {
      headers: { accept: "application/json", ...headers() },
      cache: "no-store",
    });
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

  /** The current board. Falls back to the last good copy if Jupiter is down. */
  return async function getBoard(): Promise<Board> {
    try {
      const [live, soon] = await Promise.all([
        cached("live", liveTtl, list("live")),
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
            liveTtl,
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
  };
}
