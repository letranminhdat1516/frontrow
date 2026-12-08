import { devnetConfigured, DevnetError, listMarkets } from "@/lib/server/devnet";

export async function GET() {
  if (!devnetConfigured()) {
    return Response.json({ ready: false, markets: [] }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const markets = await listMarkets();
    return Response.json({ ready: true, markets }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    // Only messages written for players go out. Anything else stays in the log.
    const status = err instanceof DevnetError ? err.status : 502;
    const message = err instanceof DevnetError ? err.message : "Devnet is not answering right now.";
    if (!(err instanceof DevnetError)) console.error("devnet markets failed:", err);
    return Response.json({ ready: true, markets: [], error: message }, { status });
  }
}
