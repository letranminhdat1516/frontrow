/* Small in-memory rate limits for the devnet routes. They are per server
   instance, which is enough to stop one script from emptying a test wallet.
   A shared store would be needed to hold the line across many instances. */

const buckets = new Map<string, number[]>();

/** Take one slot from `bucket:key` if fewer than `max` were taken in the
    window. Synchronous on purpose, so two requests cannot both pass a check
    before either records it. */
export function take(bucket: string, key: string, max: number, windowMs: number): boolean {
  const id = `${bucket}:${key}`;
  const now = Date.now();
  const hits = (buckets.get(id) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(id, hits);
    return false;
  }
  hits.push(now);
  buckets.set(id, hits);
  return true;
}

/** Return the most recent slot, for work that failed before it spent anything. */
export function giveBack(bucket: string, key: string) {
  const id = `${bucket}:${key}`;
  const hits = buckets.get(id);
  if (hits?.length) hits.pop();
}

/** The caller's address as the hosting platform reports it. A local dev
    server has no proxy in front, so every run gets its own key there and the
    per-address limits do not get in the way of testing. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
  if (ip) return ip;
  return process.env.NODE_ENV === "production" ? "unknown" : `dev-${Date.now()}`;
}
