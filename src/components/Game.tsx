"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { animate, stagger } from "animejs";
import { useEffect, useRef } from "react";
import {
  useBoardPolling,
  useDevnetSession,
  usePositionsPolling,
  usePracticeSettlement,
  useSeats,
} from "@/lib/hooks";
import { useLive, useUI } from "@/lib/store";
import { Feed } from "./hud/Feed";
import { Scoreboard } from "./hud/Scoreboard";
import { Seats } from "./hud/Seats";
import { Strip } from "./hud/Strip";
import { Ticket } from "./hud/Ticket";
import { TopBar } from "./hud/TopBar";
import { World } from "./scene/World";

const RPC = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.mainnet-beta.solana.com";

function Stage() {
  useBoardPolling();
  usePositionsPolling();
  usePracticeSettlement();
  useDevnetSession();
  const seats = useSeats();
  const board = useLive((s) => s.board);
  const boardError = useLive((s) => s.boardError);
  const sheet = useUI((s) => s.sheet);
  const setSheet = useUI((s) => s.setSheet);
  const root = useRef<HTMLDivElement>(null);
  const entered = useRef(false);

  // One entrance, once the first board is in: the panels drop onto the scene.
  useEffect(() => {
    if (!board || entered.current || !root.current) return;
    entered.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animate(root.current.querySelectorAll("[data-enter]"), {
      opacity: [0, 1],
      y: [-18, 0],
      rotate: [-2, 0],
      duration: 520,
      delay: stagger(70),
      ease: "outBack",
    });
  }, [board]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const matches = useLive.getState().board?.matches ?? [];
      if (!matches.length) return;
      const ui = useUI.getState();
      const i = matches.findIndex((m) => m.id === ui.selectedId);
      const next = (i + (e.key === "ArrowRight" ? 1 : -1) + matches.length) % matches.length;
      ui.select(matches[next].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Lets a developer fire the goal celebration from the console.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__frontrow = { live: useLive, ui: useUI };
  }, []);

  const open = seats.filter((s) => !s.settled).length;

  return (
    <main ref={root} className="relative h-dvh w-screen overflow-hidden bg-ink">
      <div className="absolute inset-0">
        <World seats={seats} />
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col p-3 sm:p-5">
        <TopBar seats={seats} />

        <div className="relative mt-3 min-h-0 flex-1">
          {/* Side panels run the full height; the scoreboard owns the middle. */}
          <div
            data-enter
            className="no-scrollbar pointer-events-auto absolute left-0 top-0 hidden max-h-full w-[326px] overflow-y-auto p-2 lg:block"
          >
            <Seats seats={seats} />
          </div>
          <div
            data-enter
            className="no-scrollbar pointer-events-auto absolute right-0 top-0 hidden max-h-full w-[340px] overflow-y-auto p-2 lg:block"
          >
            <Ticket />
          </div>

        {!board && (
          <p className="absolute inset-x-0 top-1/2 text-center text-lg text-chalk">
            {boardError
              ? `Could not load tonight's matches: ${boardError}. Trying again.`
              : "Finding tonight's matches"}
          </p>
        )}
        {board && board.matches.length === 0 && (
          <p className="absolute inset-x-0 top-1/2 px-6 text-center text-lg text-chalk">
            No matches with open prices right now. The board refreshes every few seconds.
          </p>
        )}

          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 lg:inset-x-[350px]">
          <div data-enter className="pointer-events-auto w-full max-w-[620px]">
            <Scoreboard />
          </div>
          <div className="pointer-events-auto flex w-full gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setSheet("ticket")}
              className="sticker press flex-1 rounded-lg bg-ticket px-4 py-3 text-base font-extrabold text-ink"
            >
              Pick a side
            </button>
            <button
              type="button"
              onClick={() => setSheet("seats")}
              className="sticker press rounded-lg bg-board px-4 py-3 text-base font-bold text-chalk"
            >
              Seats {open > 0 ? `(${open})` : ""}
            </button>
          </div>
          <div data-enter className="pointer-events-auto w-full">
            <Strip seats={seats} />
          </div>
          </div>
        </div>
      </div>

      {sheet && (
        <div className="absolute inset-0 z-30 flex items-end bg-night/60 lg:hidden">
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 cursor-default"
            onClick={() => setSheet(null)}
          />
          <div className="relative max-h-[86dvh] w-full overflow-y-auto p-3 pb-6">
            {sheet === "ticket" ? <Ticket /> : <Seats seats={seats} />}
            <button
              type="button"
              onClick={() => setSheet(null)}
              className="sticker press mt-3 w-full rounded-lg bg-board py-3 font-bold text-chalk"
            >
              Back to the match
            </button>
          </div>
        </div>
      )}

      <Feed />
    </main>
  );
}

export function Game() {
  return (
    <ConnectionProvider endpoint={RPC}>
      <WalletProvider wallets={[]} autoConnect>
        <Stage />
      </WalletProvider>
    </ConnectionProvider>
  );
}
