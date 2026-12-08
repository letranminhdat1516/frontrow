"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { RawPosition } from "./jup";
import { START_CASH, type Ledger } from "./ledger";
import { STATIC_SITE } from "./site";
import type { Board, SideKey } from "./types";

export type Mode = "practice" | "devnet" | "real";

export interface FeedItem {
  id: number;
  kind: "score" | "trade" | "win" | "loss" | "error" | "info";
  text: string;
  /** Solana transaction signature, when there is one to look up. */
  signature?: string;
  /** Set for devnet transactions, so the link opens the right explorer. */
  cluster?: "devnet";
  at: number;
}

interface UIState {
  mode: Mode;
  /** True once the visitor has chosen a mode themselves. */
  picked: boolean;
  selectedId: string | null;
  sideKey: SideKey | null;
  stake: number;
  sheet: "ticket" | "seats" | null;
  setMode: (m: Mode) => void;
  /** Drop to practice without counting it as the visitor's choice. */
  fallBack: () => void;
  select: (id: string) => void;
  pickSide: (k: SideKey | null) => void;
  setStake: (n: number) => void;
  setSheet: (s: UIState["sheet"]) => void;
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      // New visitors start on devnet: one tap gives them an on-chain trade.
      mode: STATIC_SITE ? "practice" : "devnet",
      picked: false,
      selectedId: null,
      sideKey: null,
      stake: 10,
      sheet: null,
      setMode: (mode) => set({ mode, picked: true }),
      fallBack: () => set({ mode: "practice" }),
      select: (selectedId) => set({ selectedId, sideKey: null }),
      pickSide: (sideKey) => set({ sideKey }),
      setStake: (stake) => set({ stake }),
      setSheet: (sheet) => set({ sheet }),
    }),
    {
      name: "frontrow-ui",
      partialize: (s) => ({ mode: s.mode, stake: s.stake, picked: s.picked }),
    },
  ),
);

interface PracticeState {
  ledger: Ledger;
  apply: (fn: (l: Ledger) => Ledger) => void;
  reset: () => void;
}

export const usePractice = create<PracticeState>()(
  persist(
    (set) => ({
      ledger: { cash: START_CASH, seats: [] },
      apply: (fn) => set((s) => ({ ledger: fn(s.ledger) })),
      reset: () => set({ ledger: { cash: START_CASH, seats: [] } }),
    }),
    { name: "frontrow-practice" },
  ),
);

interface LiveState {
  board: Board | null;
  boardError: string | null;
  positions: RawPosition[];
  feed: FeedItem[];
  /** Live bids for seats whose match has dropped off the board. */
  marks: Record<string, number | null>;
  setMark: (marketId: string, bid: number | null) => void;
  /** Bumped per match when its score changes, to fire the fireworks. */
  bursts: Record<string, number>;
  setBoard: (b: Board) => void;
  setBoardError: (e: string | null) => void;
  setPositions: (p: RawPosition[]) => void;
  say: (item: Omit<FeedItem, "id" | "at">) => void;
  drop: (id: number) => void;
  burst: (matchId: string) => void;
}

let feedId = 0;

export const useLive = create<LiveState>()((set) => ({
  board: null,
  boardError: null,
  positions: [],
  feed: [],
  marks: {},
  setMark: (marketId, bid) => set((s) => ({ marks: { ...s.marks, [marketId]: bid } })),
  bursts: {},
  setBoard: (board) => set({ board, boardError: null }),
  setBoardError: (boardError) => set({ boardError }),
  setPositions: (positions) => set({ positions }),
  say: (item) =>
    set((s) => ({
      feed: [...s.feed.slice(-4), { ...item, id: ++feedId, at: Date.now() }],
    })),
  drop: (id) => set((s) => ({ feed: s.feed.filter((f) => f.id !== id) })),
  burst: (matchId) =>
    set((s) => ({ bursts: { ...s.bursts, [matchId]: (s.bursts[matchId] ?? 0) + 1 } })),
}));
