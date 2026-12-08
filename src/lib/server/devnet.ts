import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import nacl from "tweetnacl";
import { DEVNET, MARKET_PREFIX, openMessage } from "../pmamm/constants";
import { fetchMarkets, marketState } from "../pmamm/helpers";
import type { MarketAccount } from "@pm-amm/sdk";
import type { DevnetMarket, Sport } from "../types";
import { getBoard, jupiterResult } from "./board";
import { giveBack, take } from "./limits";

/* Server side of devnet mode. One devnet-only "builder" wallet opens a pm-AMM
   market the first time someone wants to trade a side, settles it from
   Jupiter's result once the match is over, and hands new players a little
   devnet SOL for fees. Nothing here has real value. */

const LIST_TTL = 12_000;
const SEED_USDC = 60;
const MARKET_COST_SOL = 0.06;
const PLAYER_SOL = 0.02;
const PLAYER_LOW_SOL = 0.005;
/** Test USDC sent to a new player when the pm-AMM faucet has hit its daily cap. */
const PLAYER_USDC = 50;
/** The builder keeps this much test USDC back for seeding markets. */
const USDC_RESERVE = 150;
const HOUR = 3_600_000;
/** Below this the builder stops opening markets, so it can still settle the
    open ones and top up players. */
const MARKET_RESERVE_SOL = 1;
/** Below this it stops topping up players and only settles. */
const PLAYER_RESERVE_SOL = 0.2;
const MARKETS_PER_HOUR = 24;
const MARKETS_PER_IP_PER_HOUR = 8;
const FUNDS_PER_HOUR = 60;
const FUNDS_PER_IP_PER_HOUR = 4;
/** A market-open request must be signed this recently. The window is wide
    because it is checked against the visitor's own clock; replaying a request
    is harmless, since a side's market is only ever opened once. */
const SIGNATURE_WINDOW_MS = 600_000;
/** The asking wallet must hold at least this much test USDC. */
const MIN_PLAYER_USDC = 1;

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

function describe(publicKey: PublicKey, account: MarketAccount, now: number): DevnetMarket | null {
  const name = Buffer.from(account.name).toString("utf8").replace(/\0+$/, "");
  if (!name.startsWith(MARKET_PREFIX)) return null;
  const state = marketState(account, now);
  return {
    pda: publicKey.toBase58(),
    id: Number(account.marketId),
    key: name.slice(MARKET_PREFIX.length),
    yesMint: account.yesMint.toBase58(),
    endTs: account.endTs.toNumber(),
    resolved: state.resolved,
    winner: state.winner,
    price: state.price,
    expired: state.expired,
  };
}

/** Markets this server opened, by address. The RPC's program-wide listing can
    lag minutes behind a new account, so these are read directly as well. */
const opened = new Map<string, number>();
const OPENED_KEEP_MS = 6 * HOUR;

async function readMarkets(): Promise<DevnetMarket[]> {
  const { client, builder } = setup();
  // The program holds every team's markets. Ask only for the ones this
  // builder owns: the authority sits right after the 8-byte discriminator.
  const listing = client.program.account as unknown as {
    market: {
      all(filters: unknown[]): Promise<{ publicKey: PublicKey; account: MarketAccount }[]>;
    };
  };
  const all = await listing.market.all([
    { dataSize: 443 },
    { memcmp: { offset: 8, bytes: builder.publicKey.toBase58() } },
  ]);
  const now = Math.floor(Date.now() / 1000);
  const out: DevnetMarket[] = [];
  const seen = new Set<string>();
  for (const { publicKey, account } of all) {
    const market = describe(publicKey, account, now);
    if (!market) continue;
    seen.add(market.pda);
    out.push(market);
  }
  for (const [pda, at] of opened) if (Date.now() - at > OPENED_KEEP_MS) opened.delete(pda);
  const missing = [...opened.keys()].filter((pda) => !seen.has(pda));
  if (missing.length) {
    const keys = missing.map((pda) => new PublicKey(pda));
    const accounts = await fetchMarkets(client, keys);
    accounts.forEach((account, i) => {
      const market = account ? describe(keys[i], account, now) : null;
      if (market) out.push(market);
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
/** Settled markets whose seed liquidity is already back with the builder. */
const reclaimed = new Set<string>();

/** Take the builder's seed liquidity back out of a settled market, so the
    same test USDC can seed the next one. */
async function reclaim(client: PmAmmClient, connection: Connection, owner: PublicKey, m: DevnetMarket) {
  const pda = new PublicKey(m.pda);
  const position = await client.fetchLpPosition(pda, owner);
  if (!position || position.shares.isZero()) return;
  const account = await client.fetchMarket(pda);
  if (!account) return;
  await client.send.claimLpResiduals(pda).catch(() => null);
  const held = async (mint: PublicKey) =>
    Number(
      (await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner)).catch(() => null))
        ?.value.amount ?? 0,
    );
  const pairs = Math.min(await held(account.yesMint), await held(account.noMint));
  if (pairs > 0) await client.send.redeemPair(pda, pairs);
  if ((await held(account.yesMint)) + (await held(account.noMint)) > 0) {
    await client.send.claimWinnings(pda).catch(() => null);
  }
}

/** Resolve closed markets from Jupiter's result, then take the seed back.
    Two of each per pass at most, so a backlog cannot hold up the request
    that triggered it. */
async function settleDue(markets: DevnetMarket[]) {
  if (settling) return;
  settling = true;
  try {
    const { client, builder, connection } = setup();
    const due = markets.filter((m) => m.expired && !m.resolved).slice(0, 2);
    for (const m of due) {
      const result = await jupiterResult(m.key).catch(() => null);
      if (!result) continue;
      await client.send.resolveMarket(new PublicKey(m.pda), result);
      listAt = 0;
    }
    const settled = markets.filter((m) => m.resolved && !reclaimed.has(m.pda)).slice(0, 2);
    for (const m of settled) {
      reclaimed.add(m.pda);
      await reclaim(client, connection, builder.publicKey, m).catch((err) =>
        console.error("devnet reclaim failed:", err instanceof Error ? err.message : err),
      );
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

export interface OpenRequest {
  key: string;
  wallet: string;
  ts: number;
  signature: string;
}

/** Proof that the request comes from a wallet that is set up to trade: the
    wallet signed this exact request a moment ago and holds test USDC. */
async function checkPlayer(req: OpenRequest, connection: Connection) {
  let player: PublicKey;
  let signature: Uint8Array;
  try {
    player = new PublicKey(req.wallet);
    signature = Uint8Array.from(Buffer.from(req.signature, "base64"));
  } catch {
    throw new DevnetError("That request is not signed by a Solana wallet.", 401);
  }
  if (!Number.isFinite(req.ts) || Math.abs(Date.now() - req.ts) > SIGNATURE_WINDOW_MS) {
    throw new DevnetError("That request is too old. Try again.", 401);
  }
  const message = new TextEncoder().encode(openMessage(req.key, req.ts));
  if (signature.length !== 64 || !nacl.sign.detached.verify(message, signature, player.toBytes())) {
    throw new DevnetError("That request is not signed by its wallet.", 401);
  }
  if ((await usdcBalance(connection, player)) < MIN_PLAYER_USDC) {
    throw new DevnetError("Your test wallet has no test USDC yet.", 403);
  }
}

const opening = new Map<string, Promise<DevnetMarket>>();
/** Sides whose market was just opened, by time. The RPC can take a few
    seconds to list a new market, and a second one must not be opened meanwhile. */
const justOpened = new Map<string, number>();
const JUST_OPENED_MS = 90_000;

/** The open devnet market for a Jupiter side, created on first use. */
export async function ensureMarket(req: OpenRequest, ip: string): Promise<DevnetMarket> {
  const { key } = req;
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

  if (Date.now() - (justOpened.get(key) ?? 0) < JUST_OPENED_MS) {
    const listed = (await listMarkets(true)).find(
      (m) => m.key === key && !m.resolved && !m.expired,
    );
    if (listed) return listed;
    throw new DevnetError("That market is opening. Try again in a few seconds.", 503);
  }

  const { client, builder, connection } = setup();
  await checkPlayer(req, connection);

  // Another request may have started the same market while this one was
  // being checked.
  const started = opening.get(key);
  if (started) return started;

  // Opening a market spends the builder's SOL, so it is rationed. The slots
  // are taken before any further await and handed back if nothing was spent.
  if (!take("market-ip", ip, MARKETS_PER_IP_PER_HOUR, HOUR)) {
    throw new DevnetError("You have opened a lot of markets this hour. Try one that is already open.", 429);
  }
  if (!take("market", "all", MARKETS_PER_HOUR, HOUR)) {
    giveBack("market-ip", ip);
    throw new DevnetError("Front Row has opened its limit of new markets for this hour.", 429);
  }

  // Once the create transaction has been sent the SOL may be gone, so from
  // that point the rate-limit slots stay taken whatever happens next.
  let spent = false;
  const job = (async () => {
    const sol = (await connection.getBalance(builder.publicKey)) / LAMPORTS_PER_SOL;
    if (sol < MARKET_RESERVE_SOL + MARKET_COST_SOL) {
      throw new DevnetError(
        "Front Row is low on test SOL and has stopped opening new markets. Open ones still trade.",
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
    spent = true;
    justOpened.set(key, Date.now());
    const created = await client.send.createMarket({
      name: `${MARKET_PREFIX}${key}`,
      durationSecs: end - now,
      initialPriceBps: Math.min(9_700, Math.max(300, Math.round(ask * 10_000))),
      depositUsdc: SEED_USDC,
    });
    // Read the new account by its address: the program-wide listing can lag.
    opened.set(created.marketPda, Date.now());
    const pda = new PublicKey(created.marketPda);
    let market: DevnetMarket | null = null;
    for (let i = 0; i < 6 && !market; i++) {
      const account = await client.fetchMarket(pda).catch(() => null);
      market = account ? describe(pda, account, Math.floor(Date.now() / 1000)) : null;
      if (!market) await new Promise((r) => setTimeout(r, 1_000));
    }
    listAt = 0;
    if (!market) throw new DevnetError("The market was opened but is not readable yet. Try again.", 502);
    return market;
  })()
    .catch((err) => {
      if (!spent) {
        giveBack("market-ip", ip);
        giveBack("market", "all");
      }
      throw err;
    })
    .finally(() => opening.delete(key));

  opening.set(key, job);
  return job;
}

/** Send a player enough devnet SOL for a few dozen trades, and test USDC if the faucet gave none. */
export async function fundPlayer(
  address: string,
  ip: string,
): Promise<{ sent: boolean; signature?: string }> {
  let player: PublicKey;
  try {
    player = new PublicKey(address);
  } catch {
    throw new DevnetError("That is not a Solana address.");
  }
  const { builder, connection } = setup();

  // Every limit is checked and recorded here, before the first await, so
  // parallel requests cannot all slip past the same check.
  // The address and global limits go first, so a flood of made-up wallet
  // addresses is turned away before any of them is remembered.
  const release = (...buckets: [string, string][]) => buckets.forEach(([b, k]) => giveBack(b, k));
  if (!take("fund-ip", ip, FUNDS_PER_IP_PER_HOUR, HOUR)) {
    throw new DevnetError("Too many new wallets from this connection. Try again in an hour.", 429);
  }
  if (!take("fund", "all", FUNDS_PER_HOUR, HOUR)) {
    release(["fund-ip", ip]);
    throw new DevnetError("Too many new players this hour. Practice mode still works.", 429);
  }
  if (!take("fund-wallet", address, 1, HOUR)) {
    release(["fund-ip", ip], ["fund", "all"]);
    throw new DevnetError("This wallet was topped up less than an hour ago.", 429);
  }
  const all: [string, string][] = [
    ["fund-wallet", address],
    ["fund-ip", ip],
    ["fund", "all"],
  ];

  // After the transfer is submitted its outcome can be unknown (a timeout
  // does not mean it failed), so the slots are only handed back before that.
  let submitted = false;
  try {
    const needsSol = (await connection.getBalance(player)) / LAMPORTS_PER_SOL < PLAYER_LOW_SOL;
    // The browser asks the pm-AMM faucet for test USDC before it calls this.
    // A player who still has none met the faucet's daily cap, so the builder
    // lends a smaller stake from its own balance while it can spare it.
    const needsUsdc =
      (await usdcBalance(connection, player)) < MIN_PLAYER_USDC &&
      (await usdcBalance(connection, builder.publicKey)) >= USDC_RESERVE + PLAYER_USDC;
    if (!needsSol && !needsUsdc) {
      release(...all);
      return { sent: false };
    }
    const tx = new Transaction();
    if (needsSol) {
      const reserve = (await connection.getBalance(builder.publicKey)) / LAMPORTS_PER_SOL;
      if (reserve < PLAYER_RESERVE_SOL + PLAYER_SOL) {
        throw new DevnetError(
          "Front Row is out of test SOL for new players. Practice mode still works.",
          503,
        );
      }
      tx.add(
        SystemProgram.transfer({
          fromPubkey: builder.publicKey,
          toPubkey: player,
          lamports: Math.round(PLAYER_SOL * LAMPORTS_PER_SOL),
        }),
      );
    }
    if (needsUsdc) {
      const mint = new PublicKey(DEVNET.usdcMint);
      const to = getAssociatedTokenAddressSync(mint, player);
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, to, player, mint),
        createTransferInstruction(
          getAssociatedTokenAddressSync(mint, builder.publicKey),
          to,
          builder.publicKey,
          PLAYER_USDC * 1_000_000,
        ),
      );
    }
    submitted = true;
    const signature = await sendAndConfirmTransaction(connection, tx, [builder], {
      commitment: "confirmed",
    });
    return { sent: true, signature };
  } catch (err) {
    if (!submitted) release(...all);
    throw err;
  }
}
