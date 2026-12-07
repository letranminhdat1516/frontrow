export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "+$2.50" or "−$1.20", with a real minus sign. */
export const signed = (n: number) =>
  `${n < 0 ? "−" : "+"}${money(Math.abs(n))}`;

export const cents = (p: number | null) =>
  p === null ? "no price" : `${Math.round(p * 100)}¢`;

export const percent = (p: number) => `${Math.round(p * 100)}%`;

export function kickoff(beginAt: number | null, now: number): string {
  if (beginAt === null) return "Time not set";
  const mins = Math.round((beginAt - now) / 60);
  if (mins <= 0) return "Starting now";
  if (mins < 60) return `Starts in ${mins} min`;
  const at = new Date(beginAt * 1000);
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const sameDay = new Date(now * 1000).toDateString() === at.toDateString();
  return sameDay
    ? `Starts ${time}`
    : `Starts ${at.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

/** Team colours come from the feed and some are too dark to read on the board. */
export function readable(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const luma = () => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  for (let i = 0; i < 12 && luma() < 120; i++) {
    r = Math.min(255, r + (255 - r) * 0.18 + 6);
    g = Math.min(255, g + (255 - g) * 0.18 + 6);
    b = Math.min(255, b + (255 - b) * 0.18 + 6);
  }
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

/** Ink or chalk, whichever reads on the given fill. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const luma =
    0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return luma > 150 ? "#17153F" : "#FFF8E7";
}
