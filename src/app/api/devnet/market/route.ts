import { DevnetError, ensureMarket } from "@/lib/server/devnet";
import { clientIp } from "@/lib/server/limits";

// Opening a market is one devnet transaction and can take ten seconds or more.
export const maxDuration = 60;

const short = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (
      !short(body.key, 60) ||
      !short(body.wallet, 60) ||
      !short(body.signature, 120) ||
      typeof body.ts !== "number"
    ) {
      throw new DevnetError("Send `key`, `wallet`, `ts` and `signature`.");
    }
    const market = await ensureMarket(
      { key: body.key, wallet: body.wallet, ts: body.ts, signature: body.signature },
      clientIp(request),
    );
    return Response.json({ market });
  } catch (err) {
    const status = err instanceof DevnetError ? err.status : 502;
    const message =
      err instanceof DevnetError ? err.message : "Could not open the devnet market. Try again.";
    if (!(err instanceof DevnetError)) console.error("devnet market failed:", err);
    return Response.json({ error: message }, { status });
  }
}
