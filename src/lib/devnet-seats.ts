import type { DevnetMarket, Seat } from "./types";

/* Pure helpers for devnet mode, kept apart from the wallet code so they can
   be tested without a browser or an RPC. */

export interface Holding {
  /** Whole tokens. One winning token pays one test dollar. */
  ui: number;
  /** Exact amount in 6-decimal units, as the chain stores it. */
  raw: string;
}

/** What the chain does not record: what you paid, and for which match. */
export interface Note {
  matchId: string;
  matchTitle: string;
  key: string;
  sideName: string;
  abbr: string;
  color: string;
  costUsd: number;
  openedAt: number;
}

export interface Holdings {
  markets: DevnetMarket[];
  /** YES tokens held, by mint. */
  tokens: Record<string, Holding>;
  /** What each held market sells for right now, in test dollars. */
  exits: Record<string, number | null>;
}

/** Seats built from what the test wallet holds on chain. */
export function devnetSeats(state: Holdings, notes: Record<string, Note>): Seat[] {
  const out: Seat[] = [];
  for (const m of state.markets) {
    const held = state.tokens[m.yesMint];
    const note = notes[m.pda];
    if (!held || !note || held.ui < 0.000001) continue;
    const settled = m.resolved ? (m.winner === "yes" ? "won" : "lost") : null;
    const valueUsd =
      settled === "won" ? held.ui : settled === "lost" ? 0 : (state.exits[m.pda] ?? null);
    out.push({
      id: m.pda,
      mode: "devnet",
      matchId: note.matchId,
      matchTitle: note.matchTitle,
      marketId: m.key,
      sideName: note.sideName,
      abbr: note.abbr,
      color: note.color,
      contracts: held.ui,
      costUsd: note.costUsd,
      valueUsd,
      pnlUsd: valueUsd === null ? null : valueUsd - note.costUsd,
      payoutUsd: held.ui,
      claimable: settled === "won",
      settled,
      closed: m.expired && !m.resolved,
      openedAt: note.openedAt,
    });
  }
  return out;
}

/** The open devnet market for a side, if one has been created. */
export function openMarketFor(markets: DevnetMarket[], key: string): DevnetMarket | undefined {
  return markets.find((m) => m.key === key && !m.resolved && !m.expired);
}
