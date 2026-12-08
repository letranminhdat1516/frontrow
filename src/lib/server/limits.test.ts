import { describe, expect, it } from "vitest";
import { giveBack, take } from "./limits";

describe("take", () => {
  it("allows up to the limit, then refuses", () => {
    expect(take("t1", "a", 2, 60_000)).toBe(true);
    expect(take("t1", "a", 2, 60_000)).toBe(true);
    expect(take("t1", "a", 2, 60_000)).toBe(false);
  });

  it("counts each key on its own", () => {
    expect(take("t2", "a", 1, 60_000)).toBe(true);
    expect(take("t2", "b", 1, 60_000)).toBe(true);
    expect(take("t2", "a", 1, 60_000)).toBe(false);
  });

  it("frees a slot that is handed back", () => {
    expect(take("t3", "a", 1, 60_000)).toBe(true);
    giveBack("t3", "a");
    expect(take("t3", "a", 1, 60_000)).toBe(true);
  });

  it("forgets slots older than the window", async () => {
    expect(take("t4", "a", 1, 20)).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(take("t4", "a", 1, 20)).toBe(true);
  });
});
