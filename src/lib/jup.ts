/* Browser client for the Jupiter Prediction API. Calls go straight from the
   visitor's browser, so order building is checked against their own region.
   They are sent without an API key on purpose: anything bundled for the
   browser is public, so a key here would be handed to every visitor. The
   keyed, higher-limit calls live in the server route /api/board. */

const BASE = "https://api.jup.ag/prediction/v1";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const MIN_ORDER_USD = 5;

export class JupError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}

const FRIENDLY: Record<string, string> = {
  unsupported_region:
    "Jupiter does not take prediction orders from your region. Practice mode still works.",
  kalshi_buys_disabled: "This market no longer takes new buys.",
  INSUFFICIENT_FUNDS:
    "This wallet does not hold enough USDC for that stake. Add USDC on Solana or lower the stake.",
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = { "content-type": "application/json" };
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(body.code ?? body.error ?? "");
    const fromBody =
      (typeof body.message === "string" && body.message) ||
      (typeof body.error === "string" && body.error) ||
      `Jupiter answered ${res.status}.`;
    const message = FRIENDLY[code] ?? fromBody;
    throw new JupError(message, res.status, code);
  }
  return body as T;
}

export interface BuiltOrder {
  transaction: string;
  execution?: { context?: Record<string, unknown> };
  order?: { orderPubkey?: string; positionPubkey?: string };
}

export function buildBuy(owner: string, marketId: string, stakeUsd: number) {
  return call<BuiltOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({
      ownerPubkey: owner,
      marketId,
      isYes: true,
      isBuy: true,
      depositAmount: String(Math.round(stakeUsd * 1e6)),
      depositMint: USDC_MINT,
    }),
  });
}

export function buildSell(owner: string, positionPubkey: string) {
  return call<BuiltOrder>(`/positions/${positionPubkey}`, {
    method: "DELETE",
    body: JSON.stringify({ ownerPubkey: owner }),
  });
}

export function buildClaim(owner: string, positionPubkey: string) {
  return call<{ transaction?: string; message?: string }>(
    `/positions/${positionPubkey}/claim`,
    { method: "POST", body: JSON.stringify({ ownerPubkey: owner }) },
  );
}

export interface Executed {
  status: "Success" | "Failed";
  signature?: string;
  error?: string;
}

export function execute(signedTransaction: string, context?: Record<string, unknown>) {
  return call<Executed>("/execute", {
    method: "POST",
    body: JSON.stringify(context ? { signedTransaction, context } : { signedTransaction }),
  });
}

export interface OrderStatus {
  status?: string;
  latestEventType?: string;
}

export function orderStatus(orderPubkey: string) {
  return call<OrderStatus>(`/orders/status/${orderPubkey}`);
}

export interface RawPosition {
  pubkey: string;
  marketId: string;
  isYes: boolean;
  contractsDecimal?: string;
  contracts?: string;
  totalCostUsd?: string;
  valueUsd?: string | null;
  pnlUsd?: string | null;
  payoutUsd?: string;
  claimable?: boolean;
  claimed?: boolean;
  openedAt?: number;
  eventMetadata?: { eventId?: string; title?: string };
  marketMetadata?: { title?: string; result?: string | null; status?: string };
}

export async function getPositions(owner: string): Promise<RawPosition[]> {
  const res = await call<{ data?: RawPosition[] }>(
    `/positions?ownerPubkey=${owner}&start=0&end=50`,
  );
  return res.data ?? [];
}

export interface MarketNow {
  result: "yes" | "no" | null;
  /** What one contract sells for, in dollars. Null when there is no bid. */
  bid: number | null;
}

export async function getMarketNow(marketId: string): Promise<MarketNow> {
  const m = await call<{
    result?: string | null;
    pricing?: { sellYesPriceUsd?: number | string | null };
  }>(`/markets/${marketId}`);
  const bid = Number(m.pricing?.sellYesPriceUsd ?? 0);
  return {
    result: m.result === "yes" || m.result === "no" ? m.result : null,
    bid: bid > 0 ? bid / 1e6 : null,
  };
}

export function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
