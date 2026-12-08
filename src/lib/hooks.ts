"use client";

import { boardSource } from "./board-source";
import { STATIC_SITE } from "./site";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  devnetBuy,
  devnetCashOut,
  devnetClaim,
  refreshDevnet,
  startDevnet,
  useDevnet,
  useDevnetBook,
} from "./devnet";
import { devnetSeats } from "./devnet-seats";
import { money } from "./format";
import {
  base64ToBytes,
  buildBuy,
  buildClaim,
  buildSell,
  bytesToBase64,
  execute,
  getMarketNow,
  getPositions,
  MIN_ORDER_USD,
  orderStatus,
  type BuiltOrder,
  type RawPosition,
} from "./jup";
import { buy, cashOut, dismiss, markSeat, settle } from "./ledger";
import { useLive, usePractice, useUI } from "./store";
import type { Board, Match, Seat, Side } from "./types";

const BOARD_EVERY = 8_000;
const POSITIONS_EVERY = 10_000;
const DEVNET_EVERY = 15_000;
const SETTLE_EVERY = 20_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Try again.";

/** Polls the board and reports score changes to the feed. */
const browserBoard = boardSource(() => ({}), 15_000);

/** The board from this app's server, or straight from Jupiter on static hosting. */
async function readBoard(): Promise<Board> {
  if (STATIC_SITE) return browserBoard();
  const res = await fetch("/api/board", { cache: "no-store" });
  const body = (await res.json()) as Board & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? "Board unavailable");
  return body;
}

export function useBoardPolling() {
  const prev = useRef<Board | null>(null);
  useEffect(() => {
    let alive = true;
    const { setBoard, setBoardError, say, burst, select } = {
      ...useLive.getState(),
      select: useUI.getState().select,
    };
    async function tick() {
      try {
        const body = await readBoard();
        if (!alive) return;
        const before = prev.current;
        if (before) {
          for (const m of body.matches) {
            const old = before.matches.find((o) => o.id === m.id);
            if (
              old?.score &&
              m.score &&
              old.score.text !== m.score.text &&
              (old.score.home !== m.score.home || old.score.away !== m.score.away)
            ) {
              const h = m.sides[0];
              const a = m.sides[m.sides.length - 1];
              say({
                kind: "score",
                text: `${h.name} ${m.score.home}–${m.score.away} ${a.name}`,
              });
              burst(m.id);
            }
          }
        }
        prev.current = body;
        setBoard(body);
        const ui = useUI.getState();
        if (body.matches.length && !body.matches.some((m) => m.id === ui.selectedId)) {
          select(body.matches[0].id);
        }
      } catch (e) {
        if (alive) setBoardError(message(e));
      }
    }
    tick();
    const t = setInterval(tick, BOARD_EVERY);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
}

/** Keeps on-chain positions fresh while a wallet is connected in real mode. */
export function usePositionsPolling() {
  const { publicKey } = useWallet();
  const mode = useUI((s) => s.mode);
  const owner = publicKey?.toBase58() ?? null;
  useEffect(() => {
    const { setPositions } = useLive.getState();
    if (!owner || mode !== "real") {
      setPositions([]);
      return;
    }
    let alive = true;
    const tick = () =>
      getPositions(owner)
        .then((p) => alive && setPositions(p))
        .catch(() => {});
    tick();
    const t = setInterval(tick, POSITIONS_EVERY);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [owner, mode]);
}

/** Sets up the test wallet the first time devnet mode is opened, then keeps
    its markets and balances fresh while the tab is visible. */
export function useDevnetSession() {
  const mode = useUI((s) => s.mode);
  useEffect(() => {
    if (mode !== "devnet") return;
    if (STATIC_SITE) {
      useUI.getState().fallBack();
      return;
    }
    void startDevnet().then(() => {
      // A visitor who never chose devnet should not be left on a dead screen.
      const ui = useUI.getState();
      if (useDevnet.getState().status === "error" && !ui.picked && ui.mode === "devnet") {
        ui.fallBack();
        useLive.getState().say({
          kind: "info",
          text: "Devnet is not answering right now, so you are on practice chips. Switch to Devnet to try again.",
        });
      }
    });
    const t = setInterval(() => {
      if (!document.hidden) void refreshDevnet();
    }, DEVNET_EVERY);
    return () => clearInterval(t);
  }, [mode]);
}

/** Follows practice seats whose match has left the board: keeps their price
    fresh and pays them out once the market has a result. */
export function usePracticeSettlement() {
  useEffect(() => {
    let alive = true;
    async function tick() {
      const { ledger, apply } = usePractice.getState();
      const { board, say, setMark } = useLive.getState();
      if (!board) return;
      const onBoard = new Set(
        board.matches.flatMap((m) => m.sides.filter((s) => s.open).map((s) => s.marketId)),
      );
      const waiting = [
        ...new Set(
          ledger.seats
            .filter((s) => s.settled === null && !onBoard.has(s.marketId))
            .map((s) => s.marketId),
        ),
      ];
      for (const marketId of waiting.slice(0, 4)) {
        try {
          const { result, bid } = await getMarketNow(marketId);
          if (!alive) return;
          if (!result) {
            setMark(marketId, bid);
            continue;
          }
          const seat = ledger.seats.find((s) => s.marketId === marketId)!;
          apply((l) => settle(l, marketId, result));
          say(
            result === "yes"
              ? {
                  kind: "win",
                  text: `${seat.sideName} won. ${money(seat.contracts)} paid into your chips.`,
                }
              : { kind: "loss", text: `${seat.sideName} lost. That seat paid nothing.` },
          );
        } catch {
          /* The market is checked again on the next pass. */
        }
        await wait(600);
      }
    }
    const t = setInterval(tick, SETTLE_EVERY);
    const first = setTimeout(tick, 4_000);
    return () => {
      alive = false;
      clearInterval(t);
      clearTimeout(first);
    };
  }, []);
}

function findSide(board: Board | null, marketId: string): [Match, Side] | null {
  for (const m of board?.matches ?? []) {
    const s = m.sides.find((x) => x.marketId === marketId);
    if (s) return [m, s];
  }
  return null;
}

function realSeat(p: RawPosition, board: Board | null): Seat {
  const hit = findSide(board, p.marketId);
  const title = p.marketMetadata?.title ?? hit?.[1].name ?? "Position";
  const micro = (v: string | null | undefined) =>
    v === null || v === undefined ? null : Number(v) / 1e6;
  const result = p.marketMetadata?.result;
  const settled =
    result === "yes" || result === "no"
      ? (result === "yes") === p.isYes
        ? "won"
        : "lost"
      : null;
  return {
    id: p.pubkey,
    mode: "real",
    matchId: p.eventMetadata?.eventId ?? hit?.[0].id ?? "",
    matchTitle: p.eventMetadata?.title ?? hit?.[0].title ?? "",
    marketId: p.marketId,
    sideName: p.isYes ? title : `Not ${title}`,
    abbr: hit?.[1].abbr ?? title.slice(0, 3).toUpperCase(),
    color: hit?.[1].color ?? "#B8B5D6",
    contracts: Number(p.contractsDecimal ?? p.contracts ?? 0),
    costUsd: micro(p.totalCostUsd) ?? 0,
    valueUsd: micro(p.valueUsd),
    pnlUsd: micro(p.pnlUsd),
    payoutUsd: micro(p.payoutUsd) ?? 0,
    claimable: p.claimable === true && p.claimed !== true,
    settled,
    openedAt: p.openedAt ?? 0,
  };
}

/** Every seat you hold in the current mode, priced at the live bid. */
export function useSeats(): Seat[] {
  const mode = useUI((s) => s.mode);
  const board = useLive((s) => s.board);
  const positions = useLive((s) => s.positions);
  const practice = usePractice((s) => s.ledger.seats);
  const marks = useLive((s) => s.marks);
  const devMarkets = useDevnet((s) => s.markets);
  const devTokens = useDevnet((s) => s.tokens);
  const devExits = useDevnet((s) => s.exits);
  const notes = useDevnetBook((s) => s.notes);
  return useMemo(() => {
    if (mode === "devnet") {
      return devnetSeats({ markets: devMarkets, tokens: devTokens, exits: devExits }, notes);
    }
    if (mode === "real") {
      return positions.filter((p) => p.claimed !== true).map((p) => realSeat(p, board));
    }
    return practice.map((s) => {
      const side = findSide(board, s.marketId)?.[1];
      return markSeat(s, side ? side.bid : (marks[s.marketId] ?? null));
    });
  }, [mode, board, positions, practice, marks, devMarkets, devTokens, devExits, notes]);
}

export type Phase = "idle" | "opening" | "building" | "signing" | "sending" | "filling";

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "",
  opening: "Opening the market on devnet",
  building: "Building the order",
  signing: "Approve it in your wallet",
  sending: "Sending to Solana",
  filling: "Waiting for the fill",
};

export function useTrade() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const [phase, setPhase] = useState<Phase>("idle");
  const busy = phase !== "idle";

  const signAndExecute = useCallback(
    async (built: BuiltOrder): Promise<string | undefined> => {
      if (!wallet.signTransaction) throw new Error("This wallet cannot sign transactions.");
      const tx = VersionedTransaction.deserialize(base64ToBytes(built.transaction));
      setPhase("signing");
      const signed = await wallet.signTransaction(tx);
      setPhase("sending");
      const res = await execute(bytesToBase64(signed.serialize()), built.execution?.context);
      if (res.status !== "Success") {
        throw new Error(res.error || "Solana rejected the transaction.");
      }
      const orderPubkey = built.order?.orderPubkey;
      if (orderPubkey) {
        setPhase("filling");
        for (let i = 0; i < 12; i++) {
          await wait(2_000);
          const st = await orderStatus(orderPubkey).catch(() => null);
          if (st?.status === "filled") break;
          if (st?.status === "failed") {
            throw new Error("The order was placed but could not be filled. Your funds were returned.");
          }
        }
      }
      return res.signature;
    },
    [wallet],
  );

  const refresh = useCallback(async () => {
    const owner = wallet.publicKey?.toBase58();
    if (owner) {
      await getPositions(owner)
        .then(useLive.getState().setPositions)
        .catch(() => {});
    }
  }, [wallet.publicKey]);

  const buySide = useCallback(
    async (match: Match, side: Side, stake: number) => {
      const { say } = useLive.getState();
      const mode = useUI.getState().mode;
      const paysIfWin = side.ask ? money(stake / side.ask) : "";
      try {
        if (mode === "practice") {
          usePractice.getState().apply((l) =>
            buy(
              l,
              {
                matchId: match.id,
                matchTitle: match.title,
                marketId: side.marketId,
                sideName: side.name,
                abbr: side.abbr,
                color: side.color,
              },
              stake,
              side.ask,
              Date.now(),
            ),
          );
          say({
            kind: "trade",
            text: `Bought ${side.name} for ${money(stake)} in chips. Pays ${paysIfWin} if it wins.`,
          });
          return;
        }
        if (mode === "devnet") {
          const signature = await devnetBuy(
            match,
            side,
            stake,
            () => setPhase("opening"),
            () => setPhase("sending"),
          );
          say({
            kind: "trade",
            text: `Bought ${side.name} for ${money(stake)} in test USDC.`,
            signature,
            cluster: "devnet",
          });
          return;
        }
        const owner = wallet.publicKey?.toBase58();
        if (!owner) throw new Error("Connect a wallet to buy with real money.");
        if (stake < MIN_ORDER_USD) throw new Error(`The smallest real order is ${money(MIN_ORDER_USD)}.`);
        setPhase("building");
        const built = await buildBuy(owner, side.marketId, stake);
        const signature = await signAndExecute(built);
        await refresh();
        say({ kind: "trade", text: `Bought ${side.name} for ${money(stake)}.`, signature });
      } catch (e) {
        say({ kind: "error", text: message(e) });
      } finally {
        setPhase("idle");
      }
    },
    [wallet.publicKey, signAndExecute, refresh],
  );

  const cashOutSeat = useCallback(
    async (seat: Seat) => {
      const { say, board } = useLive.getState();
      try {
        if (seat.mode === "practice") {
          const side = findSide(board, seat.marketId)?.[1];
          const bid = side ? side.bid : (useLive.getState().marks[seat.marketId] ?? null);
          usePractice.getState().apply((l) => cashOut(l, seat.id, bid));
          say({
            kind: "trade",
            text: `Cashed out ${seat.sideName} for ${money(seat.valueUsd ?? 0)} in chips.`,
          });
          return;
        }
        if (seat.mode === "devnet") {
          setPhase("sending");
          const signature = await devnetCashOut(seat.id);
          say({
            kind: "trade",
            text: `Cashed out ${seat.sideName} for ${money(seat.valueUsd ?? 0)} in test USDC.`,
            signature,
            cluster: "devnet",
          });
          return;
        }
        const owner = wallet.publicKey?.toBase58();
        if (!owner) throw new Error("Connect the wallet that holds this seat.");
        setPhase("building");
        const built = await buildSell(owner, seat.id);
        const signature = await signAndExecute(built);
        await refresh();
        say({ kind: "trade", text: `Cashed out ${seat.sideName}.`, signature });
      } catch (e) {
        say({ kind: "error", text: message(e) });
      } finally {
        setPhase("idle");
      }
    },
    [wallet.publicKey, signAndExecute, refresh],
  );

  const claimSeat = useCallback(
    async (seat: Seat) => {
      const { say } = useLive.getState();
      try {
        if (seat.mode === "practice") {
          usePractice.getState().apply((l) => dismiss(l, seat.id));
          return;
        }
        if (seat.mode === "devnet") {
          if (seat.settled === "lost") {
            useDevnetBook.getState().drop(seat.id);
            return;
          }
          setPhase("sending");
          const signature = await devnetClaim(seat.id);
          say({
            kind: "win",
            text: `Claimed ${money(seat.payoutUsd)} in test USDC for ${seat.sideName}.`,
            signature,
            cluster: "devnet",
          });
          return;
        }
        const owner = wallet.publicKey?.toBase58();
        if (!owner || !wallet.signTransaction) {
          throw new Error("Connect the wallet that holds this seat.");
        }
        setPhase("building");
        const built = await buildClaim(owner, seat.id);
        if (!built.transaction) {
          say({ kind: "info", text: built.message ?? "This seat pays out on its own." });
          return;
        }
        const tx = VersionedTransaction.deserialize(base64ToBytes(built.transaction));
        setPhase("signing");
        const signed = await wallet.signTransaction(tx);
        setPhase("sending");
        const signature = await connection.sendRawTransaction(signed.serialize(), {
          maxRetries: 2,
        });
        await wait(3_000);
        await refresh();
        say({ kind: "win", text: `Claimed ${money(seat.payoutUsd)} for ${seat.sideName}.`, signature });
      } catch (e) {
        say({ kind: "error", text: message(e) });
      } finally {
        setPhase("idle");
      }
    },
    [wallet, connection, refresh],
  );

  return { phase, busy, buySide, cashOutSeat, claimSeat };
}

/** Wall clock in seconds, refreshed often enough for "starts in 12 min". */
export function useNow(everyMs = 20_000): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
