import { describe, expect, it } from "vitest";
import { clientIp, giveBack, take, trackedKeys } from "./limits";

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

describe("memory", () => {
  it("forgets a key once its only slot is handed back", () => {
    const before = trackedKeys();
    take("t5", "a", 1, 60_000);
    giveBack("t5", "a");
    expect(trackedKeys()).toBe(before);
  });

  it("stays under its cap when flooded with new keys", () => {
    for (let i = 0; i < 6_000; i++) take("t6", `wallet-${i}`, 1, 60_000);
    expect(trackedKeys()).toBeLessThanOrEqual(5_000);
  });
});

describe("clientIp", () => {
  const request = (headers: Record<string, string>) => new Request("http://x.test", { headers });
  const withEnv = (env: Record<string, string>, run: () => void) => {
    const before = { ...process.env };
    Object.assign(process.env, env);
    try {
      run();
    } finally {
      for (const k of Object.keys(env)) {
        if (before[k] === undefined) delete process.env[k];
        else process.env[k] = before[k];
      }
    }
  };
  const spoofed = {
    "x-vercel-forwarded-for": "6.6.6.6",
    "x-real-ip": "6.6.6.6",
    "x-forwarded-for": "6.6.6.6, 2.2.2.2, 3.3.3.3",
  };

  it("uses the platform's header on Vercel", () => {
    withEnv({ VERCEL: "1" }, () => {
      const r = request({ "x-vercel-forwarded-for": "9.9.9.9", "x-forwarded-for": "1.1.1.1" });
      expect(clientIp(r)).toBe("9.9.9.9");
    });
  });

  it("ignores every address header when no trusted source is configured", () => {
    withEnv({ NODE_ENV: "production" }, () => {
      expect(clientIp(request(spoofed))).toBe("unknown");
    });
  });

  it("counts trusted proxy hops from the right and never reads the left end", () => {
    withEnv({ TRUSTED_PROXY_HOPS: "1" }, () => {
      expect(clientIp(request(spoofed))).toBe("3.3.3.3");
    });
    withEnv({ TRUSTED_PROXY_HOPS: "2" }, () => {
      expect(clientIp(request(spoofed))).toBe("2.2.2.2");
    });
  });
});
