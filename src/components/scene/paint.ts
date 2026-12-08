import type { Match, Sport } from "@/lib/types";

/* The pitch markings and the stadium screen are painted on 2D canvases and
   used as textures. It keeps lines crisp and costs one draw per change. */

const W = 1024;
const H = 608;
const WHITE = "#FFF8E7";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function stroke(ctx: CanvasRenderingContext2D, width = 6, color = WHITE) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function soccer(ctx: CanvasRenderingContext2D) {
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 ? "#2FBF71" : "#28AC65";
    ctx.fillRect((i * W) / 12, 0, W / 12 + 1, H);
  }
  const m = 30;
  stroke(ctx);
  ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  line(ctx, W / 2, m, W / 2, H - m);
  circle(ctx, W / 2, H / 2, 78);
  for (const side of [0, 1]) {
    const x = side ? W - m : m;
    const d = side ? -1 : 1;
    ctx.strokeRect(Math.min(x, x + d * 140), H / 2 - 160, 140, 320);
    ctx.strokeRect(Math.min(x, x + d * 54), H / 2 - 76, 54, 152);
  }
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 8, 0, Math.PI * 2);
  ctx.fill();
}

function basketball(ctx: CanvasRenderingContext2D, home: string, away: string) {
  ctx.fillStyle = "#E9A85F";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#DB9A52";
  for (let y = 0; y < H; y += 38) ctx.fillRect(0, y, W, 3);
  const m = 30;
  for (const side of [0, 1]) {
    const x = side ? W - m - 200 : m;
    ctx.fillStyle = side ? away : home;
    ctx.fillRect(x, H / 2 - 92, 200, 184);
  }
  stroke(ctx);
  ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  line(ctx, W / 2, m, W / 2, H - m);
  circle(ctx, W / 2, H / 2, 74);
  for (const side of [0, 1]) {
    const x = side ? W - m : m;
    const d = side ? -1 : 1;
    ctx.strokeRect(Math.min(x, x + d * 200), H / 2 - 92, 200, 184);
    circle(ctx, x + d * 200, H / 2, 74);
    ctx.beginPath();
    ctx.arc(x + d * 56, H / 2, 252, side ? Math.PI / 2 + 0.38 : -Math.PI / 2 + 0.38, side ? (Math.PI * 3) / 2 - 0.38 : Math.PI / 2 - 0.38);
    ctx.stroke();
  }
}

function tennis(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#23936A";
  ctx.fillRect(0, 0, W, H);
  const x0 = 130;
  const y0 = 96;
  const cw = W - 2 * x0;
  const ch = H - 2 * y0;
  ctx.fillStyle = "#3168D8";
  ctx.fillRect(x0, y0, cw, ch);
  stroke(ctx);
  ctx.strokeRect(x0, y0, cw, ch);
  line(ctx, x0, y0 + 52, x0 + cw, y0 + 52);
  line(ctx, x0, y0 + ch - 52, x0 + cw, y0 + ch - 52);
  const sx = cw * 0.27;
  line(ctx, W / 2 - sx, y0 + 52, W / 2 - sx, y0 + ch - 52);
  line(ctx, W / 2 + sx, y0 + 52, W / 2 + sx, y0 + ch - 52);
  line(ctx, W / 2 - sx, H / 2, W / 2 + sx, H / 2);
}

function football(ctx: CanvasRenderingContext2D, home: string, away: string) {
  const zone = 96;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? "#2FBF71" : "#28AC65";
    ctx.fillRect(zone + (i * (W - 2 * zone)) / 10, 0, (W - 2 * zone) / 10 + 1, H);
  }
  ctx.fillStyle = home;
  ctx.fillRect(0, 0, zone, H);
  ctx.fillStyle = away;
  ctx.fillRect(W - zone, 0, zone, H);
  stroke(ctx, 5);
  for (let i = 0; i <= 10; i++) {
    const x = zone + (i * (W - 2 * zone)) / 10;
    line(ctx, x, 14, x, H - 14);
  }
  stroke(ctx, 8);
  ctx.strokeRect(6, 6, W - 12, H - 12);
}

function hockey(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#EDF5FF";
  ctx.fillRect(0, 0, W, H);
  stroke(ctx, 12, "#E0343C");
  line(ctx, W / 2, 0, W / 2, H);
  stroke(ctx, 12, "#2F62C9");
  line(ctx, W * 0.34, 0, W * 0.34, H);
  line(ctx, W * 0.66, 0, W * 0.66, H);
  stroke(ctx, 6, "#2F62C9");
  circle(ctx, W / 2, H / 2, 74);
  stroke(ctx, 6, "#E0343C");
  for (const x of [0.17, 0.83]) for (const y of [0.27, 0.73]) circle(ctx, W * x, H * y, 58);
  stroke(ctx, 10, "#B9C8E6");
  ctx.strokeRect(8, 8, W - 16, H - 16);
}

function plain(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#2B2870";
  ctx.fillRect(0, 0, W, H);
  stroke(ctx);
  ctx.strokeRect(30, 30, W - 60, H - 60);
  line(ctx, W / 2, 30, W / 2, H - 30);
  circle(ctx, W / 2, H / 2, 78);
}

export function paintField(sport: Sport, home: string, away: string): HTMLCanvasElement {
  const [c, ctx] = canvas(W, H);
  if (sport === "soccer") soccer(ctx);
  else if (sport === "basketball") basketball(ctx, home, away);
  else if (sport === "tennis") tennis(ctx);
  else if (sport === "football") football(ctx, home, away);
  else if (sport === "hockey") hockey(ctx);
  else plain(ctx);
  return c;
}

export interface ScreenFonts {
  wide: string;
  led: string;
}

/** The big screen behind the far stand: who is playing, the score, the clock. */
export function paintScreen(
  m: Match,
  fonts: ScreenFonts,
  sub: string,
): HTMLCanvasElement {
  const SW = 768;
  const SH = 300;
  const [c, ctx] = canvas(SW, SH);
  ctx.fillStyle = "#0A0920";
  ctx.fillRect(0, 0, SW, SH);

  const home = m.sides[0];
  const away = m.sides[m.sides.length - 1];
  ctx.fillStyle = home.color;
  ctx.fillRect(0, 0, 18, SH);
  ctx.fillStyle = away.color;
  ctx.fillRect(SW - 18, 0, 18, SH);

  // Basketball scores run to three digits a side, so the type steps down
  // with the number of digits to keep clear of the team codes.
  const sc = m.score;
  const digits =
    sc && sc.home !== null && sc.away !== null ? String(sc.home).length + String(sc.away).length : 2;
  const scoreSize = digits <= 2 ? 150 : digits <= 4 ? 112 : 86;
  const codeSize = digits <= 2 ? 76 : digits <= 4 ? 62 : 54;

  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFF8E7";
  ctx.font = `italic 900 ${codeSize}px ${fonts.wide}`;
  ctx.textAlign = "left";
  ctx.fillText(home.abbr, 44, 92);
  ctx.textAlign = "right";
  ctx.fillText(away.abbr, SW - 44, 92);

  ctx.fillStyle = "#FFB627";
  ctx.textAlign = "center";
  const s = m.score;
  if (s && s.home !== null && s.away !== null) {
    const gap = scoreSize * 0.2;
    const dot = Math.round(scoreSize * 0.12);
    ctx.font = `900 ${scoreSize}px ${fonts.led}`;
    ctx.textAlign = "right";
    ctx.fillText(String(s.home), SW / 2 - gap, 110);
    ctx.textAlign = "left";
    ctx.fillText(String(s.away), SW / 2 + gap, 110);
    ctx.fillRect(SW / 2 - dot / 2, 110 - dot * 1.8, dot, dot);
    ctx.fillRect(SW / 2 - dot / 2, 110 + dot * 0.8, dot, dot);
    ctx.textAlign = "center";
  } else {
    ctx.font = `900 96px ${fonts.led}`;
    ctx.fillText("vs", SW / 2, 100);
  }
  // The clock has a colon, which the dot-matrix face draws badly, so this
  // line is set in the text face.
  ctx.font = `800 46px ${fonts.wide}`;
  ctx.fillStyle = m.live ? "#2FBF71" : "#A9A6D9";
  ctx.fillText(sub, SW / 2, 236);
  return c;
}
