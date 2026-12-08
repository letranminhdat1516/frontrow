import { boardSource } from "../board-source";

/* One upstream poller for every visitor. The event lists are about 2 MB each
   with markets included, so the browser gets the trimmed board instead. */

const BASE = "https://api.jup.ag/prediction/v1";

const keyed = (): Record<string, string> =>
  process.env.JUP_API_KEY ? { "x-api-key": process.env.JUP_API_KEY } : {};

/** The current board. Falls back to the last good copy if Jupiter is down. */
export const getBoard = boardSource(keyed);

/** A market's result straight from Jupiter, used to settle devnet markets. */
export async function jupiterResult(marketId: string): Promise<"yes" | "no" | null> {
  const headers = { accept: "application/json", ...keyed() };
  const res = await fetch(`${BASE}/markets/${marketId}`, { headers, cache: "no-store" });
  if (!res.ok) return null;
  const body = (await res.json()) as { result?: string | null };
  return body.result === "yes" || body.result === "no" ? body.result : null;
}
