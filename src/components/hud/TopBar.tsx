"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useState } from "react";
import { money, signed } from "@/lib/format";
import { usePractice, useUI, type Mode } from "@/lib/store";
import type { Seat } from "@/lib/types";
import { Ticker } from "./Ticker";

function Pennant() {
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true">
      <rect x="2" y="1" width="3" height="28" rx="1.5" fill="#FFF8E7" />
      <path d="M5 3 L25 9 L5 15 Z" fill="#FFD23F" stroke="#0A0920" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function ModeSwitch() {
  const mode = useUI((s) => s.mode);
  const setMode = useUI((s) => s.setMode);
  const options: [Mode, string][] = [
    ["practice", "Practice"],
    ["real", "Real money"],
  ];
  return (
    <div role="group" aria-label="Play with" className="sticker flex rounded-full bg-board p-1">
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => setMode(value)}
          className={`rounded-full px-3.5 py-1.5 text-sm font-bold sm:px-4 ${
            mode === value ? "bg-ticket text-ink" : "text-mist hover:text-chalk"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function WalletButton() {
  const { wallets, select, publicKey, disconnect, connecting, wallet } = useWallet();
  const [open, setOpen] = useState(false);
  const found = wallets.filter((w) => w.readyState === WalletReadyState.Installed);

  if (publicKey) {
    const key = publicKey.toBase58();
    return (
      <button
        type="button"
        onClick={() => disconnect()}
        title="Disconnect this wallet"
        className="sticker press flex items-center gap-2 rounded-lg bg-board px-3 py-2 text-sm font-bold text-chalk"
      >
        {wallet?.adapter.icon && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={wallet.adapter.icon} alt="" width={18} height={18} />
        )}
        <span className="num text-base text-led">
          {key.slice(0, 4)}..{key.slice(-4)}
        </span>
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="sticker press rounded-lg bg-ticket px-4 py-2 text-sm font-extrabold text-ink"
      >
        {connecting ? "Connecting" : "Connect wallet"}
      </button>
      {open && (
        <div className="sticker absolute right-0 top-[calc(100%+10px)] z-40 w-64 rounded-xl bg-board p-2">
          {found.length === 0 && (
            <p className="p-2 text-sm text-mist">
              No Solana wallet found in this browser. Install Phantom or Solflare, then reload
              the page.
            </p>
          )}
          {found.map((w) => (
            <button
              key={w.adapter.name}
              type="button"
              onClick={() => {
                select(w.adapter.name);
                setOpen(false);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base font-bold text-chalk hover:bg-rail/50"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.adapter.icon} alt="" width={24} height={24} />
              {w.adapter.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TopBar({ seats }: { seats: Seat[] }) {
  const mode = useUI((s) => s.mode);
  const cash = usePractice((s) => s.ledger.cash);
  const open = seats.filter((s) => !s.settled && s.pnlUsd !== null);
  const pnl = open.reduce((sum, s) => sum + (s.pnlUsd ?? 0), 0);

  return (
    <header className="pointer-events-auto relative z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div data-enter className="flex items-center gap-2.5">
        <Pennant />
        <h1 className="wide text-[26px] text-chalk [text-shadow:3px_3px_0_#0A0920] sm:text-[32px]">
          Front Row
        </h1>
      </div>

      <div data-enter className="order-3 sm:order-none">
        <ModeSwitch />
      </div>

      <div data-enter className="flex items-center gap-3">
        {open.length > 0 && (
          <div className="sticker hidden rounded-lg bg-board px-3 py-1.5 sm:block">
            <p className="text-[11px] font-semibold text-mist">Profit so far</p>
            <Ticker
              value={pnl}
              format={signed}
              className={`num text-xl ${pnl >= 0 ? "text-pitch" : "text-card"}`}
            />
          </div>
        )}
        {mode === "practice" ? (
          <div className="sticker rounded-lg bg-board px-3 py-1.5">
            <p className="text-[11px] font-semibold text-mist">Practice chips</p>
            <Ticker value={cash} format={money} className="num text-xl text-led" />
          </div>
        ) : (
          <WalletButton />
        )}
      </div>
    </header>
  );
}
