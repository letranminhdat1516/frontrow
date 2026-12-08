import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { DEVNET, MARKET_PREFIX } from "../pmamm/constants";
import { marketState } from "../pmamm/helpers";
import type { DevnetMarket, Sport } from "../types";
import { getBoard, jupiterResult } from "./board";

/* Server side of devnet mode. One devnet-only "builder" wallet opens a pm-AMM
   market the first time someone wants to trade a side, settles it from
   Jupiter's result once the match is over, and hands new players a little
   devnet SOL for fees. Nothing here has real value. */

const LIST_TTL = 12_000;
const SEED_USDC = 60;
const MARKET_COST_SOL = 0.06;
const PLAYER_SOL = 0.02;
const PLAYER_LOW_SOL = 0.005;
const FUNDS_PER_MINUTE = 20;

/** How long after kick-off a market stays open for trading. */
const PLAY_SECS: Record<Sport, number> = {
  soccer: 8_100,
  basketball: 9_900,
  tennis: 10_800,
  football: 12_600,
  hockey: 10_200,
  other: 10_800,
};

export class DevnetError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

let cachedClient: { client: PmAmmClient; builder: Keypair; connection: Connection } | null = null;

function builderFromEnv(): Keypair | null {
  const raw = process.env.DEVNET_BUILDER_KEY;
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch {
    return null;
  }
}

function setup() {
  if (cachedClient) return cachedClient;
  const builder = builderFromEnv();
  if (!builder) {
    throw new DevnetError("Devnet mode is not set up on this server.", 503);
  }
  const connection = new Connection(process.env.DEVNET_RPC_URL ?? DEVNET.rpc, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(builder), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(
    provider,
    new PublicKey(DEVNET.programId),
    new PublicKey(DEVNET.usdcMint),
  );
  cachedClient = { client, builder, connection };
  return cachedClient;
}

export const devnetConfigured = () => builderFromEnv() !== null;

let listAt = 0;
let listData: DevnetMarket[] = [];
let listPending: Promise<DevnetMarket[]> | null = null;

async function readMarkets(): Promise<DevnetMarket[]> {
  const { client, builder } = setup();
  const all = await client.fetchAllMarkets(443);
  const now = Math.floor(Date.now() / 1000);
  const out: DevnetMarket[] = [];
  for (const { publicKey, account } of all) {
    if (!account.authority.equals(builder.publicKey)) continue;
    const name = Buffer.from(account.name).toString("utf8").replace(/\0+$/, "");
    if (!name.startsWith(MARKET_PREFIX)) continue;
    const state = marketState(account, now);
    out.push({
      pda: publicKey.toBase58(),
      id: Number(account.marketId),
      key: name.slice(MARKET_PREFIX.length),
      yesMint: account.yesMint.toBase58(),
      endTs: account.endTs.toNumber(),
      resolved: state.resolved,
      winner: state.winner,
      price: state.price,
      expired: state.expired,
    });
  }
  return out.sort((a, b) => b.endTs - a.endTs);
}

export async function listMarkets(force = false): Promise<DevnetMarket[]> {
  if (!force && Date.now() - listAt < LIST_TTL) return listData;
  if (!listPending) {
    listPending = readMarkets()
      .then((data) => {
        listData = data;
        listAt = Date.now();
        void settleDue(data);
        return data;
      })
      .finally(() => {
        listPending = null;
      });
  }
  return listPending;
}

let settling = false;

/** Resolve closed markets from Jupiter's result. Two per pass at most, so a
    backlog cannot hold up the request that triggered it. */
async function settleDue(markets: DevnetMarket[]) {
  if (settling) return;
  settling = true;
  try {
    const { client } = setup();
    const due = markets.filter((m) => m.expired && !m.resolved).slice(0, 2);
    for (const m of due) {
      const result = await jupiterResult(m.key).catch(() => null);
      if (!result) continue;
      await client.send.resolveMarket(new PublicKey(m.pda), result);
      listAt = 0;
    }
  } catch (err) {
    console.error("devnet settle failed:", err instanceof Error ? err.message : err);
  } finally {
    settling = false;
  }
}

async function usdcBalance(connection: Connection, owner: PublicKey): Promise<number> {
  const ata = getAssociatedTokenAddressSync(new PublicKey(DEVNET.usdcMint), owner);
  return connection
    .getTokenAccountBalance(ata)
    .then((b) => Number(b.value.uiAmount ?? 0))
    .catch(() => 0);
}

const opening = new Map<string, Promise<DevnetMarket>>();

/** The open devnet market for a Jupiter side, created on first use. */
export async function ensureMarket(key: string): Promise<DevnetMarket> {
  const board = await getBoard();
  const match = board.matches.find((m) => m.sides.some((s) => s.marketId === key));
  const side = match?.sides.find((s) => s.marketId === key);
  if (!match || !side || side.ask === null) {
    throw new DevnetError("That side is not on the board right now.", 404);
  }
  const ask = side.ask;

  const open = (await listMarkets()).find((m) => m.key === key && !m.resolved && !m.expired);
  if (open) return open;

  const running = opening.get(key);
  if (running) return running;

  const job = (async () => {
    const { client, builder, connection } = setup();
    const sol = (await connection.getBalance(builder.publicKey)) / LAMPORTS_PER_SOL;
    if (sol < MARKET_COST_SOL) {
      throw new DevnetError(
        "The wallet that opens devnet markets is out of test SOL. Practice mode still works.",
        503,
      );
    }
    if ((await usdcBalance(connection, builder.publicKey)) < SEED_USDC + 5) {
      await fetch(DEVNET.faucetUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: builder.publicKey.toBase58() }),
      }).catch(() => null);
    }
    const now = Math.floor(Date.now() / 1000);
    const end = Math.max((match.beginAt ?? now) + PLAY_SECS[match.sport], now + 1_800);
    const created = await client.send.createMarket({
      name: `${MARKET_PREFIX}${key}`,
      durationSecs: end - now,
      initialPriceBps: Math.min(9_700, Math.max(300, Math.round(ask * 10_000))),
      depositUsdc: SEED_USDC,
    });
    const fresh = await listMarkets(true);
    const market = fresh.find((m) => m.pda === created.marketPda);
    if (!market) throw new DevnetError("The market was opened but is not readable yet. Try again.", 502);
    return market;
  })().finally(() => opening.delete(key));

  opening.set(key, job);
  return job;
}

const funded = new Map<string, number>();
let fundWindow = { start: 0, count: 0 };

/** Send a new player enough devnet SOL to pay for a few dozen trades. */
export async function fundPlayer(address: string): Promise<{ sent: boolean; signature?: string }> {
  let player: PublicKey;
  try {
    player = new PublicKey(address);
  } catch {
    throw new DevnetError("That is not a Solana address.");
  }
  const { builder, connection } = setup();
  const have = (await connection.getBalance(player)) / LAMPORTS_PER_SOL;
  if (have >= PLAYER_LOW_SOL) return { sent: false };

  const now = Date.now();
  if (now - (funded.get(address) ?? 0) < 3_600_000) {
    throw new DevnetError("This wallet was topped up less than an hour ago.", 429);
  }
  if (now - fundWindow.start > 60_000) fundWindow = { start: now, count: 0 };
  if (fundWindow.count >= FUNDS_PER_MINUTE) {
    throw new DevnetError("Too many new players at once. Try again in a minute.", 429);
  }
  const reserve = (await connection.getBalance(builder.publicKey)) / LAMPORTS_PER_SOL;
  if (reserve < PLAYER_SOL + 0.01) {
    throw new DevnetError("Front Row is out of test SOL for new players. Practice mode still works.", 503);
  }
  fundWindow.count++;
  funded.set(address, now);
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: builder.publicKey,
      toPubkey: player,
      lamports: Math.round(PLAYER_SOL * LAMPORTS_PER_SOL),
    }),
  );
  const signature = await sendAndConfirmTransaction(connection, tx, [builder], {
    commitment: "confirmed",
  });
  return { sent: true, signature };
}
