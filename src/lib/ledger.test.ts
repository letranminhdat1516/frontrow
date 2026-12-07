import { describe, expect, it } from "vitest";
import { buy, cashOut, markSeat, settle, START_CASH, type Ledger } from "./ledger";

const fresh = (): Ledger => ({ cash: START_CASH, seats: [] });

const ticket = {
  matchId: "POLY-1",
  matchTitle: "Heat vs. Pacers",
  marketId: "POLY-1-0",
  sideName: "Heat",
  abbr: "MIA",
  color: "#C02060",
};

describe("practice ledger", () => {
  it("buys contracts at the ask", () => {
    const l = buy(fresh(), ticket, 10, 0.4, 1000);
    expect(l.cash).toBeCloseTo(START_CASH - 10);
    expect(l.seats).toHaveLength(1);
    expect(l.seats[0].contracts).toBeCloseTo(25);
    expect(l.seats[0].costUsd).toBeCloseTo(10);
  });

  it("adds to the seat you already hold on the same side", () => {
    let l = buy(fresh(), ticket, 10, 0.4, 1000);
    l = buy(l, ticket, 10, 0.5, 2000);
    expect(l.seats).toHaveLength(1);
    expect(l.seats[0].contracts).toBeCloseTo(45);
    expect(l.seats[0].costUsd).toBeCloseTo(20);
  });

  it("refuses a stake larger than the cash left", () => {
    expect(() => buy(fresh(), ticket, START_CASH + 1, 0.4, 1000)).toThrow(
      /chips/,
    );
  });

  it("refuses to buy when nobody is selling", () => {
    expect(() => buy(fresh(), ticket, 10, null, 1000)).toThrow(/price/);
  });

  it("marks a seat at the bid", () => {
    const l = buy(fresh(), ticket, 10, 0.4, 1000);
    const seat = markSeat(l.seats[0], 0.5);
    expect(seat.valueUsd).toBeCloseTo(12.5);
    expect(seat.pnlUsd).toBeCloseTo(2.5);
    expect(seat.payoutUsd).toBeCloseTo(25);
  });

  it("has no value when there is no bid", () => {
    const l = buy(fresh(), ticket, 10, 0.4, 1000);
    const seat = markSeat(l.seats[0], null);
    expect(seat.valueUsd).toBeNull();
    expect(seat.pnlUsd).toBeNull();
  });

  it("cashes out at the bid and removes the seat", () => {
    let l = buy(fresh(), ticket, 10, 0.4, 1000);
    l = cashOut(l, l.seats[0].id, 0.5);
    expect(l.seats).toHaveLength(0);
    expect(l.cash).toBeCloseTo(START_CASH + 2.5);
  });

  it("pays a dollar a contract when the side wins", () => {
    let l = buy(fresh(), ticket, 10, 0.4, 1000);
    l = settle(l, ticket.marketId, "yes");
    expect(l.cash).toBeCloseTo(START_CASH - 10 + 25);
    expect(l.seats[0].settled).toBe("won");
  });

  it("pays nothing when the side loses", () => {
    let l = buy(fresh(), ticket, 10, 0.4, 1000);
    l = settle(l, ticket.marketId, "no");
    expect(l.cash).toBeCloseTo(START_CASH - 10);
    expect(l.seats[0].settled).toBe("lost");
  });

  it("settles a market only once", () => {
    let l = buy(fresh(), ticket, 10, 0.4, 1000);
    l = settle(l, ticket.marketId, "yes");
    l = settle(l, ticket.marketId, "yes");
    expect(l.cash).toBeCloseTo(START_CASH - 10 + 25);
  });
});
