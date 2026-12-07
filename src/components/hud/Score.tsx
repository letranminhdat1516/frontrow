import type { LiveScore } from "@/lib/types";

/** Scoreboard digits with a colon made of two square lamps. */
export function Score({ score, className = "" }: { score: LiveScore | null; className?: string }) {
  if (!score || score.home === null || score.away === null) {
    return <span className={`led ${className}`}>vs</span>;
  }
  return (
    <span className={`led inline-flex items-center gap-[0.22em] ${className}`}>
      {score.home}
      <span aria-hidden="true" className="grid gap-[0.2em]">
        <span className="block h-[0.14em] w-[0.14em] bg-current" />
        <span className="block h-[0.14em] w-[0.14em] bg-current" />
      </span>
      <span className="sr-only">to</span>
      {score.away}
    </span>
  );
}
