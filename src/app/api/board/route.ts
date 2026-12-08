import { getBoard } from "@/lib/server/board";

export async function GET() {
  try {
    return Response.json(await getBoard(), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: message }, { status: 502 });
  }
}
