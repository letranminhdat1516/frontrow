"use client";

import { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEVNET, openMessage } from "./pmamm/constants";
import { fetchMarkets, minOutput, quoteSwap } from "./pmamm/helpers";
import type { Holding, Note } from "./devnet-seats";
import type { DevnetMarket, Match, Side } from "./types";

/* Devnet mode in the browser. Every visitor gets a throwaway wallet, kept in
   local storage and filled with test USDC, and trades pm-AMM markets on Solana
   devnet with it. The wallet pattern follows the pm-AMM burner kit
   (https://predict-pm-amm.dev/burner/). It is for play money only: a key in
   local storage must never hold real funds. */

const STORAGE_KEY = "frontrow-burner";
const LOW_SOL = 0.004;
const LOW_USDC = 10;
/** Tolerated price move between the quote and the fill. */
const SLIPPAGE_BPS = 300;

export type DevnetStatus = "idle" | "setting-up" | "ready" | "error";

interface DevnetState {
  status: DevnetStatus;
  error: string | null;
  address: string | null;
  sol: number;
  usdc: number;
  markets: DevnetMarket[];
  /** YES tokens held, by mint. */
  tokens: Record<string, Holding>;
  /** What each held market sells for right now, in test dollars. */
  exits: Record<string, number | null>;
}

export const useDevnet = create<DevnetState>()(() => ({
  status: "idle",
  error: null,
  address: null,
  sol: 0,
  usdc: 0,
  markets: [],
  tokens: {},
  exits: {},
}));

interface BookState {
  notes: Record<string, Note>;
  put: (pda: string, note: Note) => void;
  drop: (pda: string) => void;
}

export const useDevnetBook = create<BookState>()(
  persist(
    (set) => ({
      notes: {},
      put: (pda, note) => set((s) => ({ notes: { ...s.notes, [pda]: note } })),
      drop: (pda) =>
        set((s) => {
          const notes = { ...s.notes };
          delete notes[pda];
          return { notes };
        }),
    }),
    { name: "frontrow-devnet-book" },
  ),
);

let keypair: Keypair | null = null;
let connection: Connection | null = null;
let client: PmAmmClient | null = null;
let starting: Promise<void> | null = null;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadOrCreate(): Keypair {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return Keypair.fromSecretKey(bs58.decode(saved));
    } catch {
      /* A damaged entry is replaced below. */
    }
  }
  const kp = Keypair.generate();
  localStorage.setItem(STORAGE_KEY, bs58.encode(kp.secretKey));
  return kp;
}

function walletFor(kp: Keypair) {
  const sign = <T extends Transaction | VersionedTransaction>(tx: T): T => {
    if (tx instanceof VersionedTransaction) tx.sign([kp]);
    else tx.partialSign(kp);
    return tx;
  };
  return {
    publicKey: kp.publicKey,
    payer: kp,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T) => sign(tx),
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]) =>
      txs.map(sign),
  };
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`);
  return data;
}

async function readBalances() {
  if (!connection || !keypair) return;
  const owner = keypair.publicKey;
  const [lamports, accounts] = await Promise.all([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
  ]);
  const tokens: Record<string, Holding> = {};
  let usdc = 0;
  for (const { account } of accounts.value) {
    const info = account.data.parsed?.info as
      | { mint: string; tokenAmount: { amount: string; uiAmount: number | null } }
      | undefined;
    if (!info) continue;
    const ui = info.tokenAmount.uiAmount ?? 0;
    if (info.mint === DEVNET.usdcMint) usdc = ui;
    else if (ui > 0) tokens[info.mint] = { ui, raw: info.tokenAmount.amount };
  }
  useDevnet.setState({ sol: lamports / LAMPORTS_PER_SOL, usdc, tokens });
}

async function fund() {
  if (!keypair) return;
  const address = keypair.publicKey.toBase58();
  await readBalances();
  let faucetFailed = false;
  if (useDevnet.getState().usdc < LOW_USDC) {
    // The pm-AMM faucet mints test USDC and opens the token account.
    await post(DEVNET.faucetUrl, { wallet: address, role: "player" }).catch(() => {
      faucetFailed = true;
    });
  }
  const needsSol = useDevnet.getState().sol < LOW_SOL;
  if (needsSol || faucetFailed) {
    // Fees are paid in devnet SOL, which Front Row's own server hands out.
    // It also lends a smaller test USDC stake when the faucet is at its cap.
    await post("/api/devnet/fund", { wallet: address }).catch((err) => {
      if (needsSol) throw err;
    });
  }
  for (let i = 0; i < 8; i++) {
    await readBalances();
    const { sol, usdc } = useDevnet.getState();
    if (sol >= LOW_SOL && usdc >= LOW_USDC) return;
    await wait(1_500);
  }
  const { sol, usdc } = useDevnet.getState();
  if (sol < LOW_SOL) throw new Error("No test SOL arrived for fees. Try again in a minute.");
  if (usdc < 1) throw new Error("The test USDC faucet did not answer. Try again in a minute.");
}

/** Create or load the test wallet and make sure it can trade. Safe to call twice. */
export function startDevnet(): Promise<void> {
  if (starting) return starting;
  if (useDevnet.getState().status === "ready") return Promise.resolve();
  starting = (async () => {
    useDevnet.setState({ status: "setting-up", error: null });
    try {
      keypair ??= loadOrCreate();
      connection ??= new Connection(process.env.NEXT_PUBLIC_DEVNET_RPC_URL ?? DEVNET.rpc, "confirmed");
      client ??= PmAmmClient.fromProvider(
        new AnchorProvider(connection, walletFor(keypair), { commitment: "confirmed" }),
        new PublicKey(DEVNET.programId),
        new PublicKey(DEVNET.usdcMint),
      );
      useDevnet.setState({ address: keypair.publicKey.toBase58() });
      await fund();
      useDevnet.setState({ status: "ready" });
      await refreshDevnet();
    } catch (e) {
      useDevnet.setState({
        status: "error",
        error: e instanceof Error ? e.message : "Could not set up the test wallet.",
      });
    }
  })().finally(() => {
    starting = null;
  });
  return starting;
}

/** Markets, balances and the exact cash-out value of everything held. */
export async function refreshDevnet() {
  const res = await fetch("/api/devnet/markets", { cache: "no-store" }).catch(() => null);
  if (res?.ok) {
    const body = (await res.json()) as { markets?: DevnetMarket[] };
    useDevnet.setState({ markets: body.markets ?? [] });
  }
  if (!client || !keypair) return;
  await readBalances().catch(() => null);
  const { markets, tokens } = useDevnet.getState();
  const held = markets.filter((m) => tokens[m.yesMint] && !m.resolved && !m.expired);
  if (held.length === 0) {
    useDevnet.setState({ exits: {} });
    return;
  }
  try {
    const accounts = await fetchMarkets(
      client,
      held.map((m) => new PublicKey(m.pda)),
    );
    const exits: Record<string, number | null> = {};
    held.forEach((m, i) => {
      const account = accounts[i];
      try {
        exits[m.pda] = account
          ? quoteSwap(account, "yesToUsdc", Number(tokens[m.yesMint].raw)).out / 1e6
          : null;
      } catch {
        exits[m.pda] = null;
      }
    });
    useDevnet.setState({ exits });
  } catch {
    /* The public RPC rate-limits; the next pass picks it up. */
  }
}

function ready() {
  if (!client || !keypair || useDevnet.getState().status !== "ready") {
    throw new Error("Your test wallet is still being set up.");
  }
  return client;
}

/** Plain words for the two errors a player can actually cause. */
function explain(e: unknown): Error {
  const text = e instanceof Error ? e.message : String(e);
  if (/SlippageExceeded|6007/.test(text)) {
    return new Error("The price moved while your order was on its way. Try again.");
  }
  if (/insufficient (funds|lamports)|0x1\b/i.test(text)) {
    return new Error("Your test wallet is short of funds for this trade.");
  }
  return e instanceof Error ? e : new Error(text);
}

export async function devnetBuy(
  match: Match,
  side: Side,
  stakeUsd: number,
  onOpening: () => void,
  onSending: () => void,
): Promise<string> {
  const c = ready();
  if (stakeUsd > useDevnet.getState().usdc) {
    throw new Error("Not enough test USDC for that stake.");
  }
  onOpening();
  // The server only opens a market for a wallet that signs the request.
  const ts = Date.now();
  const proof = nacl.sign.detached(
    new TextEncoder().encode(openMessage(side.marketId, ts)),
    keypair!.secretKey,
  );
  const { market } = await post<{ market: DevnetMarket }>("/api/devnet/market", {
    key: side.marketId,
    wallet: keypair!.publicKey.toBase58(),
    ts,
    signature: btoa(String.fromCharCode(...proof)),
  });
  const pda = new PublicKey(market.pda);
  const account = await c.fetchMarket(pda);
  if (!account) throw new Error("The devnet market is not readable yet. Try again.");
  const raw = Math.round(stakeUsd * 1e6);
  onSending();
  try {
    const quote = quoteSwap(account, "usdcToYes", raw);
    const signature = await c.send.swap(pda, "usdcToYes", raw, minOutput(quote, SLIPPAGE_BPS));
    const book = useDevnetBook.getState();
    const before = book.notes[market.pda];
    book.put(market.pda, {
      matchId: match.id,
      matchTitle: match.title,
      key: side.marketId,
      sideName: side.name,
      abbr: side.abbr,
      color: side.color,
      costUsd: (before?.costUsd ?? 0) + stakeUsd,
      openedAt: before?.openedAt ?? Date.now(),
    });
    await refreshDevnet();
    return signature;
  } catch (e) {
    throw explain(e);
  }
}

export async function devnetCashOut(pdaText: string): Promise<string> {
  const c = ready();
  const market = useDevnet.getState().markets.find((m) => m.pda === pdaText);
  const held = market ? useDevnet.getState().tokens[market.yesMint] : undefined;
  if (!market || !held) throw new Error("That seat is no longer in your test wallet.");
  const pda = new PublicKey(pdaText);
  const account = await c.fetchMarket(pda);
  if (!account) throw new Error("The devnet market is not readable right now. Try again.");
  try {
    const raw = Number(held.raw);
    const quote = quoteSwap(account, "yesToUsdc", raw);
    const signature = await c.send.swap(pda, "yesToUsdc", raw, minOutput(quote, SLIPPAGE_BPS));
    useDevnetBook.getState().drop(pdaText);
    await refreshDevnet();
    return signature;
  } catch (e) {
    throw explain(e);
  }
}

export async function devnetClaim(pdaText: string): Promise<string> {
  const c = ready();
  try {
    const signature = await c.send.claimWinnings(new PublicKey(pdaText));
    useDevnetBook.getState().drop(pdaText);
    await refreshDevnet();
    return signature;
  } catch (e) {
    throw explain(e);
  }
}
