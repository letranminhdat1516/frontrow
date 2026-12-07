"use client";

import { cents, inkOn, kickoff } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useLive, useUI } from "@/lib/store";
import type { Match, Side } from "@/lib/types";
import { Score } from "./Score";

function Crest({ side }: { side: Side }) {
  return (
    <span
      className="wide grid h-9 min-w-[58px] place-items-center rounded-md border-2 border-night px-2 text-[15px]"
      style={{ background: side.color, color: inkOn(side.color) }}
    >
      {side.abbr}
    </span>
  );
}

function Status({ match, now }: { match: Match; now: number }) {
  if (!match.live) {
    return <span className="text-sm font-semibold text-mist">{kickoff(match.beginAt, now)}</span>;
  }
  return (
    <span className="flex items-center gap-2 text-sm font-bold text-pitch">
      <span className="live-dot h-2.5 w-2.5 rounded-full bg-pitch" />
      {match.score?.clock || "Live"}
    </span>
  );
}

function Arrow({ dir, onClick }: { dir: -1 | 1; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir < 0 ? "Previous match" : "Next match"}
      className="sticker press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-board text-chalk hover:bg-rail"
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path
          d={dir < 0 ? "M11.5 3 5 9l6.5 6" : "M6.5 3 13 9l-6.5 6"}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

export function Scoreboard() {
  const matches = useLive((s) => s.board?.matches) ?? [];
  const stale = useLive((s) => s.board?.stale ?? false);
  const selectedId = useUI((s) => s.selectedId);
  const select = useUI((s) => s.select);
  const now = useNow();
  const index = matches.findIndex((m) => m.id === selectedId);
  const match = matches[index];
  if (!match) return null;

  const home = match.sides[0];
  const away = match.sides[match.sides.length - 1];
  const total = match.sides.reduce((sum, s) => sum + (s.ask ?? 0), 0) || 1;
  const score = match.score;
  const step = (d: number) =>
    select(matches[(index + d + matches.length) % matches.length].id);

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <Arrow dir={-1} onClick={() => step(-1)} />
      <section
        aria-label={`${match.title} scoreboard`}
        className="sticker min-w-0 flex-1 rounded-2xl bg-board px-4 pb-3 pt-2.5"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-bold text-mist">{match.league}</span>
          <Status match={match} now={now} />
        </div>

        <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Crest side={home} />
            <span className="hidden truncate text-[15px] font-bold text-chalk sm:block">{home.name}</span>
          </div>
          <Score score={score} className="text-[34px] leading-none text-led sm:text-[40px]" />
          <div className="flex min-w-0 items-center justify-end gap-2.5">
            <span className="hidden truncate text-right text-[15px] font-bold text-chalk sm:block">{away.name}</span>
            <Crest side={away} />
          </div>
        </div>

        {match.sport === "tennis" && score?.text && (
          <p className="num mt-1 text-center text-sm text-mist">Games {score.text}</p>
        )}

        {/* How the market splits the match, one segment per side. */}
        <div className="mt-2.5 flex h-3.5 overflow-hidden rounded-full border-2 border-night">
          {match.sides.map((s) => (
            <div
              key={s.key}
              className="h-full transition-[width] duration-700 ease-out"
              style={{ width: `${((s.ask ?? 0) / total) * 100}%`, background: s.color }}
            />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[13px] font-semibold text-mist">
          {match.sides.map((s) => (
            <span key={s.key}>
              {s.key === "draw" ? "Draw" : s.abbr}{" "}
              <span className="num text-[15px] text-chalk">{cents(s.ask)}</span>
            </span>
          ))}
        </div>
        {stale && (
          <p className="mt-1 text-xs font-semibold text-led">
            Prices are a few seconds old. Reconnecting to Jupiter.
          </p>
        )}
      </section>
      <Arrow dir={1} onClick={() => step(1)} />
    </div>
  );
}
