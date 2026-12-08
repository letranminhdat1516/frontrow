"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { startDevnet, useDevnet } from "@/lib/devnet";
import { openMarketFor } from "@/lib/devnet-seats";
import { cents, inkOn, money } from "@/lib/format";
import { PHASE_LABEL, useTrade } from "@/lib/hooks";
import { MIN_ORDER_USD } from "@/lib/jup";
import { useLive, usePractice, useUI } from "@/lib/store";

const STAKES = [5, 10, 25, 50];
/** pm-AMM takes 2% of the USDC leg of every swap. */
const DEVNET_FEE = 0.02;

const NOTE = {
  practice: "Practice chips at live Jupiter prices. No wallet, no money.",
  devnet:
    "Test USDC on Solana devnet. Every buy is a real transaction from a wallet made for you, with nothing at stake.",
  real: `Real USDC on Solana, routed through Jupiter. Smallest order ${money(MIN_ORDER_USD)}.`,
};

export function Ticket() {
  const matches = useLive((s) => s.board?.matches) ?? [];
  const { selectedId, sideKey, stake, mode, pickSide, setStake, setSheet } = useUI();
  const cash = usePractice((s) => s.ledger.cash);
  const devnet = useDevnet();
  const { publicKey } = useWallet();
  const { phase, busy, buySide } = useTrade();

  const match = matches.find((m) => m.id === selectedId);
  if (!match) {
    return (
      <div className="sticker on-ticket rounded-md bg-ticket p-4 text-ink">
        <p className="font-bold">Pick a match to get a ticket.</p>
      </div>
    );
  }

  // On devnet a side trades at its own pool's price once that pool exists.
  // Until someone opens it, it will open at Jupiter's price.
  const priceOf = (marketId: string, ask: number | null) =>
    mode === "devnet" ? (openMarketFor(devnet.markets, marketId)?.price ?? ask) : ask;

  const side = match.sides.find((s) => s.key === sideKey) ?? null;
  const price = side ? priceOf(side.marketId, side.ask) : null;
  const pays = price ? (stake * (mode === "devnet" ? 1 - DEVNET_FEE : 1)) / price : null;
  // Long club names push the button to three lines, so they fall back to the code.
  const short = side ? (side.name.length <= 16 ? side.name : side.abbr) : "";

  let blocker: string | null = null;
  if (mode === "real" && !publicKey) blocker = "Connect a wallet to buy";
  else if (mode === "practice" && stake > cash) blocker = "Not enough chips";
  else if (mode === "devnet" && devnet.status === "error") blocker = "Test wallet is not ready";
  else if (mode === "devnet" && devnet.status !== "ready") blocker = "Setting up your test wallet";
  else if (mode === "devnet" && stake > devnet.usdc) blocker = "Not enough test USDC";

  let label = "Pick a side";
  if (busy) label = PHASE_LABEL[phase];
  else if (side && !price) label = "No price on this side yet";
  else if (side && blocker) label = blocker;
  else if (side) label = `Buy ${short} for ${money(stake)}`;
  const blocked = !side || !price || busy || blocker !== null;

  return (
    <div className="sticker on-ticket rounded-md bg-ticket px-4 pb-4 pt-3.5 text-ink lg:-rotate-1">
      <p className="text-[13px] font-bold">{match.league}</p>
      <h2 className="wide mt-0.5 line-clamp-2 text-[19px] leading-[1.08]">
        {match.sides[0].name} vs {match.sides[match.sides.length - 1].name}
      </h2>

      <fieldset className="mt-3 min-w-0">
        <legend className="text-[13px] font-bold">Who wins?</legend>
        <div className="mt-1.5 grid grid-cols-1 gap-1.5">
          {match.sides.map((s) => {
            const on = s.key === sideKey;
            const p = priceOf(s.marketId, s.ask);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                disabled={!p}
                onClick={() => pickSide(on ? null : s.key)}
                className={`flex items-center gap-2.5 rounded-lg border-[2.5px] border-ink px-2.5 py-1.5 text-left disabled:opacity-45 ${
                  on ? "bg-ink text-ticket" : "bg-ticket hover:bg-[#ffe27a]"
                }`}
              >
                <span
                  className="wide grid h-7 min-w-[46px] place-items-center rounded border-2 border-ink px-1.5 text-xs"
                  style={{ background: s.color, color: inkOn(s.color) }}
                >
                  {s.abbr}
                </span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{s.name}</span>
                <span className="num text-lg">{cents(p)}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-3 min-w-0">
        <legend className="text-[13px] font-bold">Stake</legend>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {STAKES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={stake === n}
              onClick={() => setStake(n)}
              className={`num rounded-full border-[2.5px] border-ink py-1.5 text-lg ${
                stake === n ? "bg-ink text-ticket" : "bg-ticket hover:bg-[#ffe27a]"
              }`}
            >
              ${n}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="tear mt-4 pt-3">
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-[15px]">
          <dt className="font-semibold">You pay</dt>
          <dd className="num text-lg">{money(stake)}</dd>
          <dt className="font-semibold">
            {mode === "devnet" ? "Pays about, if " : "Pays if "}
            {side ? (side.key === "draw" ? "it ends level" : `${short} wins`) : "you are right"}
          </dt>
          <dd className="num text-lg">{pays === null ? "$0.00" : money(pays)}</dd>
        </dl>

        <button
          type="button"
          disabled={blocked}
          onClick={async () => {
            if (!side) return;
            await buySide(match, side, stake);
            setSheet(null);
          }}
          className="press mt-2.5 w-full rounded-lg border-[2.5px] border-ink bg-ink px-3 py-2.5 text-base font-extrabold text-chalk shadow-[4px_4px_0_#0A0920] disabled:bg-ink/25 disabled:text-ink/70 disabled:shadow-none"
        >
          {label}
        </button>

        {mode === "devnet" && devnet.status === "error" ? (
          <p className="mt-2 text-[12.5px] font-semibold leading-snug">
            {devnet.error}{" "}
            <button type="button" onClick={() => void startDevnet()} className="underline underline-offset-2">
              Try again
            </button>
          </p>
        ) : (
          <p className="mt-2 text-[12.5px] font-medium leading-snug">{NOTE[mode]}</p>
        )}
      </div>
    </div>
  );
}
