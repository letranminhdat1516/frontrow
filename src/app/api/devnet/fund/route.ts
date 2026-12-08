import { DevnetError, fundPlayer } from "@/lib/server/devnet";
import { clientIp } from "@/lib/server/limits";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { wallet?: unknown };
    if (typeof body.wallet !== "string" || body.wallet.length === 0 || body.wallet.length > 60) {
      throw new DevnetError("Send the player's address as `wallet`.");
    }
    return Response.json(await fundPlayer(body.wallet, clientIp(request)));
  } catch (err) {
    const status = err instanceof DevnetError ? err.status : 502;
    const message =
      err instanceof DevnetError ? err.message : "Could not send test SOL. Try again.";
    if (!(err instanceof DevnetError)) console.error("devnet fund failed:", err);
    return Response.json({ error: message }, { status });
  }
}
