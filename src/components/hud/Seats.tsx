"use client";

import { money, signed } from "@/lib/format";
import { PHASE_LABEL, useTrade } from "@/lib/hooks";
import { useLive, usePractice, useUI } from "@/lib/store";
import type { Seat } from "@/lib/types";

function Row({
  seat,
  busy,
  onCashOut,
  onClaim,
}: {
  seat: Seat;
  busy: boolean;
  onCashOut: () => void;
  onClaim: () => void;
}) {
  const select = useUI((s) => s.select);
  const setSheet = useUI((s) => s.setSheet);
  const onBoard = useLive((s) => s.board?.matches.some((m) => m.id === seat.matchId) ?? false);
  const up = (seat.pnlUsd ?? 0) >= 0;

  return (
    <li className="rounded-xl border-2 border-night bg-ink p-2.5">
      <button
        type="button"
        disabled={!onBoard}
        onClick={() => {
          select(seat.matchId);
          setSheet(null);
        }}
        className="flex w-full items-start gap-2.5 text-left"
      >
        <span
          className="mt-0.5 h-9 w-2 shrink-0 rounded-full border-2 border-night"
          style={{ background: seat.color }}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-chalk">{seat.sideName}</span>
          <span className="block truncate text-[13px] text-mist">{seat.matchTitle}</span>
        </span>
        <span className="text-right">
          {seat.settled ? (
            <span className={`wide text-[15px] ${seat.settled === "won" ? "text-pitch" : "text-card"}`}>
              {seat.settled === "won" ? "Won" : "Lost"}
            </span>
          ) : seat.pnlUsd === null ? (
            <span className="text-[13px] text-mist">No bid</span>
          ) : (
            <span className={`num text-lg ${up ? "text-pitch" : "text-card"}`}>
              {signed(seat.pnlUsd)}
            </span>
          )}
          <span className="block text-[12px] text-mist">paid {money(seat.costUsd)}</span>
        </span>
      </button>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[13px] text-mist">
          {seat.settled === "lost" ? "Paid nothing" : `Pays ${money(seat.payoutUsd)} on a win`}
        </span>
        {seat.settled === null && seat.closed && (
          <span className="text-right text-[13px] font-semibold text-led">Waiting for the result</span>
        )}
        {seat.settled === null && !seat.closed && (
          <button
            type="button"
            disabled={busy || seat.valueUsd === null}
            onClick={onCashOut}
            className="press rounded-md border-2 border-night bg-chalk px-2.5 py-1 text-[13px] font-extrabold text-ink shadow-[3px_3px_0_#0A0920] disabled:opacity-40 disabled:shadow-none"
          >
            {seat.valueUsd === null ? "No buyer yet" : `Cash out ${money(seat.valueUsd)}`}
          </button>
        )}
        {seat.settled !== null &&
          (seat.mode === "practice" || seat.claimable || seat.mode === "devnet") && (
          <button
            type="button"
            disabled={busy}
            onClick={onClaim}
            className="press rounded-md border-2 border-night bg-ticket px-2.5 py-1 text-[13px] font-extrabold text-ink shadow-[3px_3px_0_#0A0920] disabled:opacity-40"
          >
            {seat.claimable ? `Claim ${money(seat.payoutUsd)}` : "Clear"}
          </button>
        )}
      </div>
    </li>
  );
}

export function Seats({ seats }: { seats: Seat[] }) {
  const mode = useUI((s) => s.mode);
  const reset = usePractice((s) => s.reset);
  const { phase, busy, cashOutSeat, claimSeat } = useTrade();
  const sorted = [...seats].sort((a, b) => b.openedAt - a.openedAt);

  return (
    <section aria-label="Your seats" className="sticker rounded-2xl bg-board p-3">
      <div className="flex items-baseline justify-between">
        <h2 className="wide text-lg text-chalk">Your seats</h2>
        {mode === "practice" && seats.length > 0 && (
          <button
            type="button"
            onClick={() => reset()}
            className="text-[13px] font-semibold text-mist underline decoration-rail underline-offset-4 hover:text-chalk"
          >
            Start over with $1,000
          </button>
        )}
      </div>

      {busy && <p className="mt-2 text-sm font-semibold text-led">{PHASE_LABEL[phase]}</p>}

      {sorted.length === 0 ? (
        <p className="mt-2 text-[14px] leading-snug text-mist">
          {mode === "real"
            ? "No seats in this wallet yet. Buy a side on the ticket and it lands here, with your flag on the pitch."
            : "No seats yet. Pick a side on the ticket and it lands here, with your flag on the pitch."}
        </p>
      ) : (
        <ul className="no-scrollbar mt-2.5 grid max-h-[46dvh] grid-cols-1 gap-2 overflow-y-auto">
          {sorted.map((seat) => (
            <Row
              key={seat.id}
              seat={seat}
              busy={busy}
              onCashOut={() => cashOutSeat(seat)}
              onClaim={() => claimSeat(seat)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
