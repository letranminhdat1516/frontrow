export type Sport =
  | "soccer"
  | "basketball"
  | "tennis"
  | "football"
  | "hockey"
  | "other";

export type SideKey = "home" | "draw" | "away";

/** One outcome of a match. Buying it means buying YES on `marketId`. */
export interface Side {
  key: SideKey;
  marketId: string;
  name: string;
  abbr: string;
  color: string;
  /** Price to buy one contract, in dollars (0..1). Null when nobody is selling. */
  ask: number | null;
  /** Price you get for selling one contract, in dollars. Null when nobody is buying. */
  bid: number | null;
  open: boolean;
  result: "yes" | "no" | null;
}

export interface LiveScore {
  home: number | null;
  away: number | null;
  /** Raw score as the feed gives it, for example "2-1" or "4-6, 7-5, 1-4". */
  text: string;
  period: string;
  clock: string;
  status: string;
  live: boolean;
  ended: boolean;
}

export interface Match {
  id: string;
  title: string;
  league: string;
  sport: Sport;
  live: boolean;
  /** Unix seconds. */
  beginAt: number | null;
  /** Dollars traded in the last 24 hours. */
  volume24h: number;
  sides: Side[];
  score: LiveScore | null;
}

export interface Board {
  matches: Match[];
  fetchedAt: number;
  /** True when the upstream call failed and this is the last good copy. */
  stale: boolean;
}

/** A position, from the practice ledger or from the chain. */
export interface Seat {
  id: string;
  mode: "practice" | "real";
  matchId: string;
  matchTitle: string;
  marketId: string;
  sideName: string;
  abbr: string;
  color: string;
  contracts: number;
  costUsd: number;
  /** What it sells for right now. Null when there is no bid. */
  valueUsd: number | null;
  pnlUsd: number | null;
  /** Paid out if this side wins. */
  payoutUsd: number;
  claimable: boolean;
  settled: "won" | "lost" | null;
  openedAt: number;
}
