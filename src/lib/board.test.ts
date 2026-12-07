import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/events.json";
import { buildBoard, momentum, normalizeEvent, parseScore } from "./board";

const events = fixture.data as unknown[];
const byId = (id: string) =>
  events.find((e) => (e as { eventId: string }).eventId === id);

// Heat vs Pacers tips off at 1796688000.
const NOW = 1796685700;

describe("normalizeEvent", () => {
  it("reads a two-way game with home first", () => {
    const m = normalizeEvent(byId("POLY-1472340"), null)!;
    expect(m.title).toBe("Heat vs. Pacers");
    expect(m.sport).toBe("basketball");
    expect(m.league).toBe("NBA");
    expect(m.sides.map((s) => s.key)).toEqual(["home", "away"]);
    expect(m.sides.map((s) => s.abbr)).toEqual(["MIA", "IND"]);
    expect(m.sides[0].ask).toBeCloseTo(0.4);
    expect(m.sides[0].bid).toBeCloseTo(0.39);
    expect(m.sides[1].marketId).toBe("POLY-7415547-1");
    expect(m.volume24h).toBeGreaterThan(0);
  });

  it("orders a soccer match home, draw, away", () => {
    const m = normalizeEvent(byId("POLY-1475122"), null)!;
    expect(m.sport).toBe("soccer");
    expect(m.sides.map((s) => s.key)).toEqual(["home", "draw", "away"]);
    expect(m.sides.map((s) => s.name)).toEqual([
      "FC Barcelona",
      "Draw",
      "Manchester City FC",
    ]);
    expect(m.sides[1].abbr).toBe("DRAW");
  });

  it("ignores markets that are not the match winner", () => {
    const m = normalizeEvent(byId("POLY-1475122"), null)!;
    expect(m.sides).toHaveLength(3);
  });

  it("drops events with no match-winner market", () => {
    expect(normalizeEvent(byId("POLY-904907"), null)).toBeNull();
  });

  it("separates two players who share one colour", () => {
    const m = normalizeEvent(byId("POLY-1514306"), null)!;
    expect(m.sport).toBe("tennis");
    expect(m.sides[0].name).toBe("Samuel Heredia");
    expect(m.sides[0].abbr).toBe("HER");
    expect(m.sides[0].color).not.toBe(m.sides[1].color);
  });

  it("treats a zero bid as no bid", () => {
    const m = normalizeEvent(byId("POLY-1520265"), null)!;
    const loser = m.sides.find((s) => s.name === "Kate Sharabura")!;
    expect(loser.bid).toBeNull();
    expect(loser.ask).toBeCloseTo(0.001);
  });
});

describe("parseScore", () => {
  it("splits a single score into home and away", () => {
    const s = parseScore(
      {
        score: "2-1",
        period: "2H",
        elapsed: "67",
        status: "InProgress",
        live: true,
        ended: false,
      },
      "soccer",
    );
    expect([s.home, s.away]).toEqual([2, 1]);
    expect(s.clock).toBe("67'");
  });

  it("counts tennis sets and keeps the set string", () => {
    const s = parseScore(
      {
        score: "4-6, 7-5, 1-4",
        period: "S3",
        elapsed: null,
        status: "inprogress",
        live: true,
        ended: false,
      },
      "tennis",
    );
    expect(s.text).toBe("4-6, 7-5, 1-4");
    expect([s.home, s.away]).toEqual([1, 1]);
    expect(s.clock).toBe("Set 3");
  });
});

describe("momentum", () => {
  it("is the home share of the two team prices", () => {
    const m = normalizeEvent(byId("POLY-1472340"), null)!;
    expect(momentum(m)).toBeCloseTo(0.4 / (0.4 + 0.61));
  });

  it("sits in the middle when prices are missing", () => {
    const m = normalizeEvent(byId("POLY-1472340"), null)!;
    m.sides[0].ask = null;
    expect(momentum(m)).toBe(0.5);
  });
});

describe("buildBoard", () => {
  const scores = [
    {
      eventId: "POLY-724732",
      score: "0-0",
      period: "SUS",
      elapsed: "",
      status: "Suspended",
      live: true,
      ended: false,
    },
  ];
  const board = buildBoard(events, scores, NOW);
  const ids = board.map((m) => m.id);

  it("drops matches that are already decided", () => {
    // Imabari draw trades at 99 cents, the ITF match at 100.
    expect(ids).not.toContain("POLY-1477326");
    expect(ids).not.toContain("POLY-1520265");
  });

  it("drops suspended games that started days ago", () => {
    expect(ids).not.toContain("POLY-724732");
  });

  it("puts live matches before the ones about to start", () => {
    expect(ids[0]).toBe("POLY-1514306");
    expect(ids).toContain("POLY-1472340");
    expect(ids).toContain("POLY-1475122");
    expect(ids.indexOf("POLY-1472340")).toBeLessThan(
      ids.indexOf("POLY-1475122"),
    );
  });

  it("lists each match once", () => {
    const twice = buildBoard([...events, ...events], scores, NOW);
    expect(twice).toHaveLength(board.length);
  });
});
