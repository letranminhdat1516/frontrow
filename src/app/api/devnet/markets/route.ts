import { devnetConfigured, DevnetError, listMarkets } from "@/lib/server/devnet";

export async function GET() {
  if (!devnetConfigured()) {
    return Response.json({ ready: false, markets: [] }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const markets = await listMarkets();
    return Response.json({ ready: true, markets }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof DevnetError ? err.status : 502;
    const message = err instanceof Error ? err.message : "Devnet is unreachable.";
    return Response.json({ ready: true, markets: [], error: message }, { status });
  }
}
