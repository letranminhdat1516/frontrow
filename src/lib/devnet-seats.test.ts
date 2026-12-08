import { describe, expect, it } from "vitest";
import { devnetSeats, openMarketFor, type Note } from "./devnet-seats";
import type { DevnetMarket } from "./types";

const market = (over: Partial<DevnetMarket> = {}): DevnetMarket => ({
  pda: "PDA1",
  id: 7,
  key: "POLY-1-0",
  yesMint: "MINT1",
  endTs: 2_000_000_000,
  resolved: false,
  winner: null,
  price: 0.4,
  expired: false,
  ...over,
});

const note: Note = {
  matchId: "POLY-1",
  matchTitle: "Heat vs. Pacers",
  key: "POLY-1-0",
  sideName: "Heat",
  abbr: "MIA",
  color: "#C02060",
  costUsd: 10,
  openedAt: 1000,
};

const tokens = { MINT1: { ui: 24.5, raw: "24500000" } };

describe("devnetSeats", () => {
  it("prices an open seat at its exact cash-out quote", () => {
    const [seat] = devnetSeats({ markets: [market()], tokens, exits: { PDA1: 9.4 } }, { PDA1: note });
    expect(seat.mode).toBe("devnet");
    expect(seat.marketId).toBe("POLY-1-0");
    expect(seat.contracts).toBeCloseTo(24.5);
    expect(seat.valueUsd).toBeCloseTo(9.4);
    expect(seat.pnlUsd).toBeCloseTo(-0.6);
    expect(seat.payoutUsd).toBeCloseTo(24.5);
    expect(seat.claimable).toBe(false);
  });

  it("has no value while the quote is missing", () => {
    const [seat] = devnetSeats({ markets: [market()], tokens, exits: {} }, { PDA1: note });
    expect(seat.valueUsd).toBeNull();
    expect(seat.pnlUsd).toBeNull();
  });

  it("marks a resolved YES as won and claimable at a dollar a token", () => {
    const m = market({ resolved: true, winner: "yes", expired: true });
    const [seat] = devnetSeats({ markets: [m], tokens, exits: {} }, { PDA1: note });
    expect(seat.settled).toBe("won");
    expect(seat.claimable).toBe(true);
    expect(seat.valueUsd).toBeCloseTo(24.5);
    expect(seat.pnlUsd).toBeCloseTo(14.5);
  });

  it("marks a resolved NO as lost and worth nothing", () => {
    const m = market({ resolved: true, winner: "no", expired: true });
    const [seat] = devnetSeats({ markets: [m], tokens, exits: {} }, { PDA1: note });
    expect(seat.settled).toBe("lost");
    expect(seat.claimable).toBe(false);
    expect(seat.valueUsd).toBe(0);
    expect(seat.pnlUsd).toBeCloseTo(-10);
  });

  it("flags a seat whose market has closed but has no result yet", () => {
    const m = market({ expired: true });
    const [seat] = devnetSeats({ markets: [m], tokens, exits: {} }, { PDA1: note });
    expect(seat.closed).toBe(true);
    expect(seat.settled).toBeNull();
    expect(seat.valueUsd).toBeNull();
  });

  it("skips tokens with no note and notes with no tokens", () => {
    expect(devnetSeats({ markets: [market()], tokens, exits: {} }, {})).toEqual([]);
    expect(devnetSeats({ markets: [market()], tokens: {}, exits: {} }, { PDA1: note })).toEqual([]);
  });
});

describe("openMarketFor", () => {
  it("finds the market still open for a side", () => {
    const closed = market({ pda: "OLD", expired: true });
    const open = market({ pda: "NEW" });
    expect(openMarketFor([closed, open], "POLY-1-0")?.pda).toBe("NEW");
  });

  it("returns nothing when every market for the side has closed", () => {
    expect(openMarketFor([market({ resolved: true, winner: "yes" })], "POLY-1-0")).toBeUndefined();
    expect(openMarketFor([market()], "POLY-2-0")).toBeUndefined();
  });
});
