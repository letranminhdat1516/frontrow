import { DevnetError, ensureMarket } from "@/lib/server/devnet";

// Opening a market is one devnet transaction and can take ten seconds or more.
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { key?: unknown };
    if (typeof body.key !== "string" || body.key.length === 0 || body.key.length > 60) {
      throw new DevnetError("Send the Jupiter market id as `key`.");
    }
    return Response.json({ market: await ensureMarket(body.key) });
  } catch (err) {
    const status = err instanceof DevnetError ? err.status : 502;
    const message =
      err instanceof DevnetError ? err.message : "Could not open the devnet market. Try again.";
    if (!(err instanceof DevnetError)) console.error("devnet market failed:", err);
    return Response.json({ error: message }, { status });
  }
}
