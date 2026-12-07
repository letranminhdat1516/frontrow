import type { LiveScore, Match, Side, SideKey, Sport } from "./types";

/* The Jupiter Prediction API returns loosely typed JSON, so everything that
   crosses this file is read defensively. */

type Raw = Record<string, unknown>;

const obj = (v: unknown): Raw =>
  v && typeof v === "object" ? (v as Raw) : {};
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

const FALLBACK = { home: "#FF5A3C", away: "#3D7BFF", draw: "#B8B5D6" } as const;

/** A side this close to a dollar means the match is settled in all but name. */
const DECIDED_AT = 0.97;
const STALE_AFTER_S = 6 * 3600;
const UPCOMING_WINDOW_S = 48 * 3600;

const SPORT_TAGS: [Sport, string[]][] = [
  ["soccer", ["soccer"]],
  ["basketball", ["basketball", "nba", "wnba", "ncaab"]],
  ["tennis", ["tennis", "atp", "wta", "itf"]],
  ["football", ["nfl", "cfb", "football"]],
  ["hockey", ["hockey", "nhl"]],
];

function sportOf(tags: string[]): Sport {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  for (const [sport, keys] of SPORT_TAGS) {
    if (keys.some((k) => set.has(k))) return sport;
  }
  return "other";
}

function hex(v: unknown): string | null {
  const s = str(v).trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : null;
}

function rgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function distance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function abbrOf(name: string, given: string): string {
  const source = given || name.split(/\s+/).pop() || name;
  const letters = source.replace(/[^\p{L}]/gu, "");
  return (letters || name).slice(0, 3).toUpperCase();
}

/** "La Paz: A vs B" and "A vs. B" both give ["A", "B"]. */
function teamsOf(title: string): string[] {
  const body = title.includes(": ") ? title.slice(title.indexOf(": ") + 2) : title;
  return body.split(/\s+vs\.?\s+/i).map((t) => t.trim());
}

export function parseScore(raw: unknown, sport: Sport): LiveScore {
  const r = obj(raw);
  const text = str(r.score);
  const period = str(r.period);
  const elapsed = str(r.elapsed);
  const live = r.live === true;
  const ended = r.ended === true;
  let home: number | null = null;
  let away: number | null = null;
  let clock = PERIODS[period] ?? period;

  if (sport === "tennis") {
    const sets = text
      .split(",")
      .map((s) => s.trim().match(/^(\d+)-(\d+)/))
      .filter((m): m is RegExpMatchArray => m !== null);
    // The last set is still being played unless the match is over.
    const done = ended ? sets : sets.slice(0, -1);
    home = done.filter((m) => Number(m[1]) > Number(m[2])).length;
    away = done.filter((m) => Number(m[2]) > Number(m[1])).length;
    const set = period.match(/^S(\d)$/);
    if (set) clock = `Set ${set[1]}`;
  } else {
    const m = text.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      home = Number(m[1]);
      away = Number(m[2]);
    }
    if (sport === "soccer" && elapsed) clock = `${elapsed}'`;
    else if (elapsed) clock = `${clock} ${elapsed}`.trim();
  }

  return { home, away, text, period, clock, status: str(r.status), live, ended };
}

const PERIODS: Record<string, string> = {
  "1H": "1st half",
  "2H": "2nd half",
  HT: "Half time",
  FT: "Full time",
  OT: "Overtime",
  SUS: "Suspended",
};

export function normalizeEvent(raw: unknown, rawScore: unknown): Match | null {
  const e = obj(raw);
  const id = str(e.eventId);
  const meta = obj(e.metadata);
  const title = str(meta.title);
  if (!id || !title) return null;

  const markets = (Array.isArray(e.markets) ? e.markets : [])
    .map(obj)
    .filter((m) => m.sportsMarketType === "moneyline");
  if (markets.length < 2) return null;

  const tags = (Array.isArray(e.tags) ? e.tags : []).map(str);
  const sport = sportOf(tags);
  const names = teamsOf(title);

  const isDraw = (m: Raw) => str(m.title).toLowerCase() === "draw";
  const nameOf = (m: Raw) => str(obj(m.team).name) || str(m.title);
  const teams = markets.filter((m) => !isDraw(m));
  if (teams.length !== 2) return null;

  // The event title lists the home side first.
  const homeIdx = teams.findIndex(
    (m) => nameOf(m) === names[0] || str(m.title) === names[0],
  );
  const ordered: [SideKey, Raw][] = [];
  const home = teams[homeIdx === 1 ? 1 : 0];
  const away = teams[homeIdx === 1 ? 0 : 1];
  ordered.push(["home", home]);
  const draw = markets.find(isDraw);
  if (draw) ordered.push(["draw", draw]);
  ordered.push(["away", away]);

  const sides: Side[] = ordered.map(([key, m]) => {
    const pricing = obj(m.pricing);
    const ask = num(pricing.buyYesPriceUsd);
    const bid = num(pricing.sellYesPriceUsd);
    const team = obj(m.team);
    const name = key === "draw" ? "Draw" : nameOf(m);
    const result = str(m.result);
    return {
      key,
      marketId: str(m.marketId),
      name,
      abbr: key === "draw" ? "DRAW" : abbrOf(name, str(team.abbreviation)),
      color: key === "draw" ? FALLBACK.draw : (hex(team.color) ?? FALLBACK[key]),
      ask: ask && ask > 0 ? ask / 1e6 : null,
      bid: bid && bid > 0 ? bid / 1e6 : null,
      open: m.status === "open",
      result: result === "yes" || result === "no" ? result : null,
    };
  });

  // Two sides in near-identical colours are unreadable on the pitch.
  const h = sides[0];
  const a = sides[sides.length - 1];
  if (distance(h.color, a.color) < 90) {
    a.color =
      distance(h.color, FALLBACK.away) >= distance(h.color, FALLBACK.home)
        ? FALLBACK.away
        : FALLBACK.home;
  }

  const score = rawScore ? parseScore(rawScore, sport) : null;
  const sub = str(e.subcategory);
  const league = (sub && sub.length <= 5 ? sub : str(meta.league) || sub).toUpperCase();

  return {
    id,
    title,
    league,
    sport,
    live: e.isLive === true || score?.live === true,
    beginAt: num(e.beginAt),
    volume24h: (num(e.volume24hr) ?? 0) / 1e6,
    sides,
    score,
  };
}

/** Home's share of the two team prices, 0..1. Drives the ball on the pitch. */
export function momentum(m: Match): number {
  const h = m.sides[0].ask;
  const a = m.sides[m.sides.length - 1].ask;
  if (h === null || a === null || h + a === 0) return 0.5;
  return h / (h + a);
}

function worthShowing(m: Match, now: number): boolean {
  const teams = m.sides.filter((s) => s.key !== "draw");
  if (teams.some((s) => !s.open || s.ask === null)) return false;
  if (m.sides.some((s) => (s.ask ?? 0) >= DECIDED_AT)) return false;
  if (m.score?.ended) return false;
  if (/suspend|postpon|cancel/i.test(m.score?.status ?? "")) return false;
  if (m.beginAt === null) return m.live;
  if (now - m.beginAt > STALE_AFTER_S) return false;
  if (!m.live && m.beginAt - now > UPCOMING_WINDOW_S) return false;
  return true;
}

export function buildBoard(
  events: unknown[],
  scores: unknown[],
  now: number,
  limit = 9,
): Match[] {
  const scoreById = new Map(scores.map((s) => [str(obj(s).eventId), s]));
  const seen = new Set<string>();
  const out: Match[] = [];
  for (const raw of events) {
    const id = str(obj(raw).eventId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const m = normalizeEvent(raw, scoreById.get(id) ?? null);
    if (m && worthShowing(m, now)) out.push(m);
  }
  const live = out
    .filter((m) => m.live)
    .sort((a, b) => b.volume24h - a.volume24h);
  const soon = out
    .filter((m) => !m.live)
    .sort((a, b) => b.volume24h - a.volume24h);
  // Keep seats for the big games about to start, so a night of small live
  // matches cannot crowd them off the board.
  const soonSlots = Math.min(soon.length, Math.max(4, limit - live.length));
  const liveSlots = Math.min(live.length, limit - soonSlots);
  const picked = soon
    .slice(0, limit - liveSlots)
    .sort((a, b) => (a.beginAt ?? 0) - (b.beginAt ?? 0));
  return [...live.slice(0, liveSlots), ...picked];
}
