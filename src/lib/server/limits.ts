/* Small in-memory rate limits for the devnet routes. They are per server
   instance, which is enough to stop one script from emptying a test wallet.
   A shared store would be needed to hold the line across many instances. */

interface Bucket {
  hits: number[];
  windowMs: number;
}

const buckets = new Map<string, Bucket>();
/** Keys are partly chosen by callers (wallet addresses), so the map is capped. */
const MAX_KEYS = 5_000;

function prune(now: number) {
  for (const [id, b] of buckets) {
    if (b.hits.every((t) => now - t >= b.windowMs)) buckets.delete(id);
  }
  // Still full of live keys: drop the oldest ones first.
  for (const id of buckets.keys()) {
    if (buckets.size <= MAX_KEYS) break;
    buckets.delete(id);
  }
}

/** Take one slot from `bucket:key` if fewer than `max` were taken in the
    window. Synchronous on purpose, so two requests cannot both pass a check
    before either records it. */
export function take(bucket: string, key: string, max: number, windowMs: number): boolean {
  const id = `${bucket}:${key}`;
  const now = Date.now();
  const hits = (buckets.get(id)?.hits ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(id, { hits, windowMs });
    return false;
  }
  hits.push(now);
  buckets.set(id, { hits, windowMs });
  if (buckets.size > MAX_KEYS) prune(now);
  return true;
}

/** Return the most recent slot, for work that failed before it spent anything. */
export function giveBack(bucket: string, key: string) {
  const id = `${bucket}:${key}`;
  const b = buckets.get(id);
  if (!b) return;
  b.hits.pop();
  if (b.hits.length === 0) buckets.delete(id);
}

/** How many keys are being tracked. For tests. */
export const trackedKeys = () => buckets.size;

/** The caller's address, from a source the caller cannot write.
    - On Vercel the platform overwrites its own headers, so those are used,
      and only there: anywhere else a caller could send them.
    - Behind your own proxies, set TRUSTED_PROXY_HOPS to how many of them
      append to X-Forwarded-For. The entry that many places from the right is
      the one the outermost trusted proxy saw. The left end is never used.
    - With neither, every caller shares one key in production, so the
      per-address limits act as one shared limit instead of none.
    A local dev server gets a fresh key per request, to stay out of the way. */
export function clientIp(request: Request): string {
  const h = request.headers;
  if (process.env.VERCEL) {
    const platform = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip");
    if (platform) return platform.split(",")[0].trim();
  }
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (Number.isInteger(hops) && hops > 0) {
    const chain = (h.get("x-forwarded-for") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const ip = chain[chain.length - hops];
    if (ip) return ip;
  }
  return process.env.NODE_ENV === "production" ? "unknown" : `dev-${Date.now()}`;
}
