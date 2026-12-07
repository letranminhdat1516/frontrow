import type { Seat } from "./types";

/** Practice mode: play chips, real prices. Nothing here touches a wallet. */

export const START_CASH = 1000;

export interface PracticeSeat {
  id: string;
  matchId: string;
  matchTitle: string;
  marketId: string;
  sideName: string;
  abbr: string;
  color: string;
  contracts: number;
  costUsd: number;
  openedAt: number;
  settled: "won" | "lost" | null;
}

export interface Ledger {
  cash: number;
  seats: PracticeSeat[];
}

export type Ticket = Pick<
  PracticeSeat,
  "matchId" | "matchTitle" | "marketId" | "sideName" | "abbr" | "color"
>;

const usd = (n: number) => `$${n.toFixed(2)}`;

export function buy(
  l: Ledger,
  ticket: Ticket,
  stakeUsd: number,
  ask: number | null,
  now: number,
): Ledger {
  if (ask === null || ask <= 0) {
    throw new Error("Nobody is selling this side right now, so there is no price.");
  }
  if (stakeUsd > l.cash) {
    throw new Error(`You have ${usd(l.cash)} in chips. Lower the stake.`);
  }
  const contracts = stakeUsd / ask;
  const held = l.seats.find(
    (s) => s.marketId === ticket.marketId && s.settled === null,
  );
  const seats = held
    ? l.seats.map((s) =>
        s === held
          ? { ...s, contracts: s.contracts + contracts, costUsd: s.costUsd + stakeUsd }
          : s,
      )
    : [
        ...l.seats,
        {
          ...ticket,
          id: `p-${ticket.marketId}-${now}`,
          contracts,
          costUsd: stakeUsd,
          openedAt: now,
          settled: null,
        },
      ];
  return { cash: l.cash - stakeUsd, seats };
}

export function cashOut(l: Ledger, seatId: string, bid: number | null): Ledger {
  const seat = l.seats.find((s) => s.id === seatId);
  if (!seat || seat.settled !== null) return l;
  if (bid === null || bid <= 0) {
    throw new Error("Nobody is buying this side right now. Try again in a moment.");
  }
  return {
    cash: l.cash + seat.contracts * bid,
    seats: l.seats.filter((s) => s.id !== seatId),
  };
}

/** A winning contract pays one dollar, a losing one pays nothing. */
export function settle(l: Ledger, marketId: string, result: "yes" | "no"): Ledger {
  let cash = l.cash;
  const seats = l.seats.map((s) => {
    if (s.marketId !== marketId || s.settled !== null) return s;
    if (result === "yes") cash += s.contracts;
    return { ...s, settled: result === "yes" ? ("won" as const) : ("lost" as const) };
  });
  return { cash, seats };
}

export function dismiss(l: Ledger, seatId: string): Ledger {
  return { ...l, seats: l.seats.filter((s) => s.id !== seatId) };
}

export function markSeat(s: PracticeSeat, bid: number | null): Seat {
  const valueUsd =
    s.settled === "won"
      ? s.contracts
      : s.settled === "lost"
        ? 0
        : bid !== null && bid > 0
          ? s.contracts * bid
          : null;
  return {
    id: s.id,
    mode: "practice",
    matchId: s.matchId,
    matchTitle: s.matchTitle,
    marketId: s.marketId,
    sideName: s.sideName,
    abbr: s.abbr,
    color: s.color,
    contracts: s.contracts,
    costUsd: s.costUsd,
    valueUsd,
    pnlUsd: valueUsd === null ? null : valueUsd - s.costUsd,
    payoutUsd: s.contracts,
    claimable: false,
    settled: s.settled,
    openedAt: s.openedAt,
  };
}
