"use client";

import { useEffect } from "react";
import { explorerTx } from "@/lib/pmamm/constants";
import { useLive, type FeedItem } from "@/lib/store";

const BAND: Record<FeedItem["kind"], string> = {
  score: "bg-ticket",
  trade: "bg-pitch",
  win: "bg-pitch",
  loss: "bg-card",
  error: "bg-card",
  info: "bg-mist",
};

function Note({ item }: { item: FeedItem }) {
  const drop = useLive((s) => s.drop);
  useEffect(() => {
    const t = setTimeout(() => drop(item.id), item.kind === "error" ? 9000 : 6500);
    return () => clearTimeout(t);
  }, [item.id, item.kind, drop]);

  return (
    <li className="sticker pointer-events-auto flex overflow-hidden rounded-lg bg-board">
      <span className={`w-2.5 shrink-0 ${BAND[item.kind]}`} />
      <div className="px-3 py-2">
        <p className="text-[14px] font-semibold leading-snug text-chalk">{item.text}</p>
        {item.signature && (
          <a
            href={explorerTx(item.signature, item.cluster)}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] font-semibold text-led underline underline-offset-4"
          >
            See it on Solana Explorer
          </a>
        )}
      </div>
    </li>
  );
}

/** What just happened: goals, fills, payouts and anything that went wrong. */
export function Feed() {
  const feed = useLive((s) => s.feed);
  return (
    <ul
      aria-live="polite"
      className="pointer-events-none absolute left-1/2 top-[118px] z-40 flex w-[min(92vw,400px)] -translate-x-1/2 flex-col gap-2 lg:bottom-7 lg:left-7 lg:top-auto lg:w-[310px] lg:translate-x-0 lg:flex-col-reverse"
    >
      {feed.map((item) => (
        <Note key={item.id} item={item} />
      ))}
    </ul>
  );
}
