"use client";

import { useEffect, useRef } from "react";
import { kickoff } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useLive, useUI } from "@/lib/store";
import type { Seat } from "@/lib/types";
import { Score } from "./Score";

/** Every match on the board, in one row. Yours carry a yellow pennant. */
export function Strip({ seats }: { seats: Seat[] }) {
  const matches = useLive((s) => s.board?.matches) ?? [];
  const selectedId = useUI((s) => s.selectedId);
  const select = useUI((s) => s.select);
  const now = useNow();
  const current = useRef<HTMLButtonElement>(null);
  const mine = new Set(seats.filter((s) => !s.settled).map((s) => s.matchId));

  useEffect(() => {
    current.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  return (
    <nav aria-label="Matches" className="no-scrollbar flex gap-2 overflow-x-auto px-1 pb-2 pt-3 [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto">
      {matches.map((m) => {
        const on = m.id === selectedId;
        const home = m.sides[0];
        const away = m.sides[m.sides.length - 1];
        const s = m.score;
        return (
          <button
            key={m.id}
            ref={on ? current : undefined}
            type="button"
            aria-current={on}
            onClick={() => select(m.id)}
            className={`press relative flex shrink-0 items-center gap-2 rounded-lg border-[2.5px] border-night px-2.5 py-1.5 shadow-[3px_3px_0_#0A0920] ${
              on ? "bg-ticket text-ink" : "bg-board text-chalk hover:bg-rail"
            }`}
          >
            {mine.has(m.id) && (
              <svg
                className="absolute -right-1.5 -top-2.5"
                width="16"
                height="18"
                viewBox="0 0 16 18"
                aria-label="You hold a seat"
              >
                <rect x="1" y="1" width="2.5" height="16" rx="1" fill="#FFF8E7" stroke="#0A0920" />
                <path d="M3.5 2 L15 5.5 L3.5 9 Z" fill="#FFD23F" stroke="#0A0920" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            )}
            <span className="flex h-4 overflow-hidden rounded-sm border-[1.5px] border-night">
              <span className="w-2" style={{ background: home.color }} />
              <span className="w-2" style={{ background: away.color }} />
            </span>
            <span className="wide text-[13px]">
              {home.abbr}
              <Score score={s} className="mx-1.5 text-[15px] not-italic" />
              {away.abbr}
            </span>
            {m.live ? (
              <span className={`live-dot h-2 w-2 rounded-full ${on ? "bg-ink" : "bg-pitch"}`} aria-label="Live" />
            ) : (
              <span className={`text-[12px] font-semibold ${on ? "text-ink/80" : "text-mist"}`}>
                {kickoff(m.beginAt, now).replace(/^Starts (in )?/, "")}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
