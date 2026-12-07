"use client";

import dynamic from "next/dynamic";

/* The game reads the wallet, local storage and WebGL, none of which exist on
   the server, so it only renders in the browser. */
const Game = dynamic(() => import("./Game").then((m) => m.Game), {
  ssr: false,
  loading: () => (
    <main className="grid h-dvh place-items-center bg-ink">
      <p className="wide text-3xl text-chalk">Front Row</p>
    </main>
  ),
});

export function GameLoader() {
  return <Game />;
}
