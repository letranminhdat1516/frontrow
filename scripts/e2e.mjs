// End-to-end check of Front Row in headless Chrome. Start the app first
// (pnpm dev), then run: pnpm e2e
// Set FRONTROW_URL if the app is not on http://localhost:3000/.
//  0. Devnet mode, only with FRONTROW_DEVNET=1 (it spends devnet SOL): a new
//     visitor gets a funded test wallet, buys, and cashes out on chain.
//  1. Practice mode: buy, seat appears, cash out.
//  2. Real mode with an injected test wallet against the real Jupiter API
//     (the wallet is empty, so Jupiter must refuse and the app must say why).
//  3. Real mode with Jupiter's order endpoints mocked in the shape its docs
//     describe, to check deserialize -> sign -> execute -> positions.
import { chromium } from "playwright-core";
import crypto from "node:crypto";
import * as web3 from "@solana/web3.js";

const URL = (process.env.FRONTROW_URL ?? "http://localhost:3000").replace(/\/?$/, "/");
const JUP = "https://api.jup.ag/prediction/v1";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  [" + detail + "]" : ""}`);
};

const kp = web3.Keypair.generate();
const ADDRESS = kp.publicKey.toBase58();

const walletScript = `
(() => {
  const SEED = new Uint8Array(${JSON.stringify([...kp.secretKey.slice(0, 32)])});
  const PUB = new Uint8Array(${JSON.stringify([...kp.publicKey.toBytes()])});
  const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  const account = { address: "${ADDRESS}", publicKey: PUB, chains: ["solana:mainnet"], features: ["solana:signTransaction"] };
  let accounts = [];
  const listeners = [];
  const emit = () => listeners.forEach((l) => l({ accounts }));
  const wallet = {
    version: "1.0.0",
    name: "Test Wallet",
    icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
    chains: ["solana:mainnet"],
    get accounts() { return accounts; },
    features: {
      "standard:connect": { version: "1.0.0", connect: async () => { accounts = [account]; emit(); return { accounts }; } },
      "standard:disconnect": { version: "1.0.0", disconnect: async () => { accounts = []; emit(); } },
      "standard:events": { version: "1.0.0", on: (_e, l) => { listeners.push(l); return () => {}; } },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0],
        signTransaction: async (...inputs) => {
          const key = await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", d: b64url(SEED), x: b64url(PUB), ext: true }, { name: "Ed25519" }, false, ["sign"]);
          return Promise.all(inputs.map(async ({ transaction }) => {
            const tx = new Uint8Array(transaction);
            const n = tx[0];
            const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, tx.slice(1 + 64 * n)));
            tx.set(sig, 1);
            window.__signed = (window.__signed || 0) + 1;
            return { signedTransaction: tx };
          }));
        },
      },
    },
  };
  const register = (api) => api.register(wallet);
  window.addEventListener("wallet-standard:app-ready", (e) => register(e.detail));
  window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
})();
`;

function unsignedTx() {
  const msg = new web3.TransactionMessage({
    payerKey: kp.publicKey,
    recentBlockhash: web3.Keypair.generate().publicKey.toBase58(),
    instructions: [web3.SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: kp.publicKey, lamports: 0 })],
  }).compileToV0Message();
  return Buffer.from(new web3.VersionedTransaction(msg).serialize()).toString("base64");
}

function signatureValid(b64) {
  const tx = web3.VersionedTransaction.deserialize(Buffer.from(b64, "base64"));
  const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(kp.publicKey.toBytes())]);
  const key = crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(tx.message.serialize()), key, Buffer.from(tx.signatures[0]));
}

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
// Chrome logs every failed request. In step 2 Jupiter is expected to answer 400.
let expect400 = false;

// New visitors land on devnet, which funds a wallet. The practice and
// real-money runs start as a visitor who already chose practice.
const CHOSE_PRACTICE = `localStorage.setItem("frontrow-ui", JSON.stringify({ state: { mode: "practice", stake: 10, picked: true }, version: 0 }));`;

async function open(withWallet, fresh = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (!fresh) await ctx.addInitScript(CHOSE_PRACTICE);
  if (withWallet) await ctx.addInitScript(walletScript);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (expect400 && /status of 400/.test(m.text())) return;
    errors.push("console: " + m.text().slice(0, 160));
  });
  await page.goto(URL);
  await page.waitForSelector(".on-ticket fieldset button", { timeout: 30000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const ticket = (page) => page.locator(".on-ticket").first();
const feedText = (page) => page.locator("ul[aria-live] li").allInnerTexts();
const chips = async (page) => Number((await page.locator("header .num").last().innerText()).replace(/[$,]/g, ""));

// ---------- 0. Devnet, on chain
if (process.env.FRONTROW_DEVNET === "1") {
  const { ctx, page } = await open(false, true);
  const devnetRpc = new web3.Connection("https://api.devnet.solana.com", "confirmed");
  const header = () => page.locator("header").innerText();
  const landed = async (href) => {
    const sig = new globalThis.URL(href).pathname.split("/").pop();
    const { value } = await devnetRpc.getSignatureStatuses([sig], { searchTransactionHistory: true });
    return value[0] !== null && value[0].err === null;
  };
  check("devnet: a new visitor starts in devnet mode", (await page.getByRole("button", { name: "Devnet", exact: true }).getAttribute("aria-pressed")) === "true");
  await page.waitForFunction(() => /Test USDC, wallet/.test(document.querySelector("header")?.textContent ?? ""), null, { timeout: 60000 }).catch(() => {});
  check("devnet: test wallet is funded with 1,000 test USDC", /Test USDC, wallet .+\$1,000\.00/s.test(await header()), (await header()).replace(/\n+/g, " | ").slice(-60));
  await ticket(page).locator("fieldset").first().locator("button").first().click();
  await ticket(page).getByRole("button", { name: "$5", exact: true }).click();
  await ticket(page).locator("button").last().click();
  const buyLink = page.locator('ul[aria-live] a[href*="cluster=devnet"]').first();
  await buyLink.waitFor({ timeout: 90000 }).catch(() => {});
  check("devnet: feed confirms the buy", (await feedText(page)).some((t) => /Bought .+ for \$5\.00 in test USDC/.test(t)), (await feedText(page)).join(" | "));
  const buyHref = await buyLink.getAttribute("href").catch(() => null);
  check("devnet: the buy landed on Solana devnet without error", buyHref !== null && (await landed(buyHref)), buyHref ?? "no link");
  await page.waitForTimeout(3000);
  const seats = page.locator('section[aria-label="Your seats"]').first();
  check("devnet: on-chain tokens show as a seat", (await seats.locator("li").count()) === 1, (await seats.innerText()).replace(/\n+/g, " | "));
  check("devnet: test USDC drops by the stake", /\$995\.00/.test(await header()));
  await page.waitForTimeout(7000);
  await seats.getByRole("button", { name: /Cash out/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("ul[aria-live] li")].some((li) => /Cashed out/.test(li.textContent ?? "")), null, { timeout: 90000 }).catch(() => {});
  const outHref = await page.locator('ul[aria-live] li', { hasText: "Cashed out" }).locator("a").getAttribute("href").catch(() => null);
  check("devnet: the cash-out landed on Solana devnet without error", outHref !== null && (await landed(outHref)), outHref ?? "no link");
  await page.waitForTimeout(3000);
  check("devnet: seat is gone after the cash-out", (await seats.locator("li").count()) === 0);
  await ctx.close();
}

// ---------- 1. Practice
{
  const { ctx, page } = await open(false);
  check("practice: starts with $1,000.00 in chips", (await chips(page)) === 1000);
  const side = ticket(page).locator("fieldset").first().locator("button").first();
  const sideName = (await side.innerText()).split("\n")[1] ?? "";
  await side.click();
  await ticket(page).getByRole("button", { name: "$10", exact: true }).click();
  const cta = ticket(page).locator("button").last();
  check("practice: buy button names the side and stake", /Buy .+ for \$10\.00/.test(await cta.innerText()), await cta.innerText());
  await cta.click();
  await page.waitForTimeout(900);
  check("practice: chips drop by the stake", (await chips(page)) === 990, String(await chips(page)));
  const seats = page.locator('section[aria-label="Your seats"]').first();
  check("practice: seat is listed", (await seats.locator("li").count()) === 1 && (await seats.innerText()).includes(sideName.trim()), sideName.trim());
  check("practice: feed confirms the buy", (await feedText(page)).some((t) => /Bought .+ for \$10\.00 in chips/.test(t)));
  check("practice: strip marks the match as yours", (await page.locator('nav[aria-label="Matches"] svg[aria-label="You hold a seat"]').count()) === 1);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("frontrow-practice")).state.ledger);
  check("practice: ledger saved in the browser", stored.seats.length === 1 && Math.abs(stored.cash - 990) < 1e-9);
  await page.reload();
  await page.waitForSelector('section[aria-label="Your seats"] li', { timeout: 30000 });
  check("practice: seat survives a reload", true);
  const out = page.locator('section[aria-label="Your seats"]').first().getByRole("button", { name: /Cash out/ });
  const value = Number((await out.innerText()).replace(/[^0-9.]/g, ""));
  await out.click();
  await page.waitForTimeout(900);
  const after = await chips(page);
  check("practice: cash out pays the shown value", Math.abs(after - (990 + value)) < 0.011, `990 + ${value} = ${after}`);
  check("practice: seat is gone after cash out", (await page.locator('section[aria-label="Your seats"]').first().locator("li").count()) === 0);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(600);
  check("keyboard: right arrow moves to the next match", (await page.locator('nav[aria-label="Matches"] button[aria-current="true"]').count()) === 1);
  await ctx.close();
}

// ---------- 2. Real mode, real Jupiter, empty wallet
{
  expect400 = true;
  const { ctx, page } = await open(true);
  const jup = [];
  page.on("response", (r) => { if (r.url().startsWith(JUP)) jup.push(`${r.request().method()} ${r.url().slice(JUP.length).split("?")[0]} ${r.status()}`); });
  await page.getByRole("button", { name: "Real money" }).click();
  await page.getByRole("button", { name: "Connect wallet" }).click();
  const item = page.getByRole("button", { name: "Test Wallet" });
  check("wallet: an injected Wallet Standard wallet is listed", (await item.count()) === 1);
  await item.click();
  await page.waitForTimeout(2500);
  const short = `${ADDRESS.slice(0, 4)}..${ADDRESS.slice(-4)}`;
  check("wallet: connects on select and shows the address", (await page.locator("header").innerText()).includes(short), short);
  await page.waitForTimeout(1500);
  check("wallet: positions are read from Jupiter for that address", jup.some((l) => l.startsWith("GET /positions 200")), jup.filter((l) => l.includes("/positions")).join(", "));
  await ticket(page).locator("fieldset").first().locator("button").first().click();
  await ticket(page).getByRole("button", { name: "$5", exact: true }).click();
  await ticket(page).locator("button").last().click();
  await page.waitForTimeout(4000);
  const feed = await feedText(page);
  check("real: order request reaches Jupiter", jup.some((l) => l.startsWith("POST /orders")), jup.filter((l) => l.includes("/orders")).join(", "));
  check("real: empty wallet gets a plain explanation", feed.some((t) => t.includes("does not hold enough USDC")), feed.join(" | "));
  check("real: nothing was signed for a refused order", (await page.evaluate(() => window.__signed || 0)) === 0);
  await ctx.close();
  expect400 = false;
}

// ---------- 3. Real mode, Jupiter order endpoints mocked per its docs
{
  const { ctx, page } = await open(true);
  const seen = { order: null, execute: [], status: 0 };
  let holding = false;
  let pendingSell = false;
  let target = null;
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" };
  const json = (route, body, status = 200) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });

  await page.route(`${JUP}/**`, async (route) => {
    const req = route.request();
    const path = req.url().slice(JUP.length).split("?")[0];
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (req.method() === "POST" && path === "/orders") {
      seen.order = req.postDataJSON();
      return json(route, { transaction: unsignedTx(), txMeta: { blockhash: "x", lastValidBlockHeight: 1 }, execution: { context: { token: "ctx-buy" } }, order: { orderPubkey: "ORDER1", positionPubkey: "POS1" } });
    }
    if (req.method() === "DELETE" && path === "/positions/POS1") {
      pendingSell = true;
      seen.sellBody = req.postDataJSON();
      return json(route, { transaction: unsignedTx(), execution: { context: { token: "ctx-sell" } }, order: { orderPubkey: "ORDER2" } });
    }
    if (req.method() === "POST" && path === "/execute") {
      const body = req.postDataJSON();
      const valid = signatureValid(body.signedTransaction);
      seen.execute.push({ valid, context: body.context });
      if (valid) holding = !pendingSell;
      return json(route, valid ? { status: "Success", signature: "5".repeat(64) } : { status: "Failed", error: "bad signature" });
    }
    if (path.startsWith("/orders/status/")) {
      seen.status++;
      return json(route, { status: "filled" });
    }
    if (path === "/positions") {
      const data = holding && target
        ? [{ pubkey: "POS1", ownerPubkey: ADDRESS, marketId: target.marketId, isYes: true, contracts: "12", contractsDecimal: "12.5", totalCostUsd: "5000000", valueUsd: "5200000", pnlUsd: "200000", payoutUsd: "12500000", claimable: false, claimed: false, openedAt: 1796687000, eventMetadata: { eventId: target.matchId, title: target.matchTitle }, marketMetadata: { title: target.sideName, result: null, status: "open" } }]
        : [];
      return json(route, { data, pagination: { start: 0, end: data.length, total: data.length, hasNext: false } });
    }
    return route.continue();
  });

  const board = await (await fetch(URL + "api/board")).json();
  await page.getByRole("button", { name: "Real money" }).click();
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await page.waitForTimeout(2000);
  const firstSide = ((await ticket(page).locator("fieldset").first().locator("button").first().innerText()).split("\n")[1] ?? "").trim();
  const match = board.matches.find((m) => m.sides[0].name === firstSide) ?? board.matches[0];
  target = { marketId: match.sides[0].marketId, matchId: match.id, matchTitle: match.title, sideName: match.sides[0].name };

  await ticket(page).locator("fieldset").first().locator("button").first().click();
  await ticket(page).getByRole("button", { name: "$5", exact: true }).click();
  await ticket(page).locator("button").last().click();
  await page.waitForTimeout(6000);

  const o = seen.order ?? {};
  check("real: order carries owner, market, side, stake and USDC mint",
    o.ownerPubkey === ADDRESS && o.marketId === target.marketId && o.isYes === true && o.isBuy === true && o.depositAmount === "5000000" && o.depositMint === USDC,
    JSON.stringify(o));
  check("real: wallet is asked to sign once", (await page.evaluate(() => window.__signed || 0)) === 1);
  check("real: signed transaction verifies against the wallet key", seen.execute[0]?.valid === true);
  check("real: execution context is passed back unchanged", seen.execute[0]?.context?.token === "ctx-buy");
  check("real: fill status is polled", seen.status >= 1, String(seen.status));
  const seats = page.locator('section[aria-label="Your seats"]').first();
  const seatText = await seats.innerText();
  check("real: on-chain position shows as a seat with its profit", seatText.includes(target.sideName) && seatText.includes("+$0.20") && seatText.includes("Pays $12.50"), seatText.replace(/\n+/g, " | "));
  check("real: feed links the buy to Solana Explorer", (await page.locator('ul[aria-live] a[href^="https://explorer.solana.com/tx/"]').count()) >= 1);

  await seats.getByRole("button", { name: /Cash out \$5\.20/ }).click();
  await page.waitForTimeout(6000);
  check("real: cash out sends the owner and signs again", seen.sellBody?.ownerPubkey === ADDRESS && (await page.evaluate(() => window.__signed || 0)) === 2);
  check("real: cash-out transaction verifies and keeps its context", seen.execute[1]?.valid === true && seen.execute[1]?.context?.token === "ctx-sell");
  check("real: seat is gone after the cash out", (await seats.locator("li").count()) === 0);
  await ctx.close();
}

check("no page errors or console errors", errors.length === 0, errors.slice(0, 4).join(" || "));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
