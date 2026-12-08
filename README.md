# Front Row

Front Row shows your prediction market positions as live 3D stadiums. Every position you hold sits on one screen next to its live score, and every trade is a Solana transaction.

[![The opening of the demo video: the app with three devnet positions held while the Warriors score](docs/demo.gif)](https://drive.google.com/file/d/1uLPUSbcFawe2XCzLe8dHdSZH4FqnoQQ5/view)

[Try it live](https://frontrow.letranminhdat.com/) | [Watch the demo video (2 min 18 s)](https://drive.google.com/file/d/1uLPUSbcFawe2XCzLe8dHdSZH4FqnoQQ5/view) | [How it uses Solana](#how-it-uses-solana) | [Run it](#run-it) | [How it was checked](#how-it-was-checked) | [Not done yet](#not-done-yet)

Built for the Solana "Perps and Prediction Markets" hackathon, December 2026.

The video plays in the browser from Google Drive. The full-quality file is on the [releases page](https://github.com/letranminhdat1516/frontrow/releases/tag/demo).

The live copy at https://frontrow.letranminhdat.com/ is the full app with devnet mode, on a small VPS behind Cloudflare. A [static mirror on GitHub Pages](https://letranminhdat1516.github.io/frontrow/) has the board, practice mode and real-money mode, without devnet.

## Contents

- [The problem](#the-problem)
- [What Front Row does](#what-front-row-does)
- [How to read a stadium](#how-to-read-a-stadium)
- [Three ways to play](#three-ways-to-play)
- [How it uses Solana](#how-it-uses-solana)
- [Run it](#run-it)
- [Where things are](#where-things-are)
- [How it was checked](#how-it-was-checked)
- [Not done yet](#not-done-yet)
- [For judges](#for-judges)
- [Built with](#built-with)

## The problem

A fan who holds positions on three or four matches in one evening has them spread over a list of rows. Following them means opening each market in turn, and the scores are in another app. When a goal goes in, the fan has to work out which position just moved.

Solana's November 2026 Request for Startups asked for a "game-day mode for prediction markets": one live screen that gathers a fan's positions across several matches, built on a market layer that already exists. Front Row is that screen.

## What Front Row does

![Front Row in devnet mode with two seats held: Barcelona to beat Manchester City, and the Pacers to beat the Heat](docs/front-row.png)

Each match on the board is a small 3D stadium floating over the clouds. The score and the clock come from the live feed, the crowd is coloured by each side's price, and a yellow flag stands on the pitch wherever you hold a position.

- Watch up to nine matches at once: the ones in play, plus the biggest games about to start. Click an island, use the strip at the bottom, or press the left and right arrow keys.
- Buy a side from the yellow ticket. Stakes are $5, $10, $25 or $50, and the ticket shows what you get if you are right before you commit.
- See every position in "Your seats": what it cost, what it sells for now, and what it pays on a win.
- Cash out any seat at the current price, or claim it once the match is settled.

Open the app and you are trading on Solana devnet within about ten seconds. It makes a wallet for you in the browser and fills it with test USDC. Every buy after that is a real transaction you can open on Solana Explorer. Nothing is installed and nothing is at stake.

## How to read a stadium

Nothing in the scene is decoration. Each part shows one number.

| What you see | What it means |
| --- | --- |
| The screen behind the far stand | Score and match clock, or the time to kick-off |
| Fans in the far stand, by colour | Each side's share of the price. 12 red fans out of 18 means the market gives red about two chances in three |
| Boards along the near touchline | The same split as one bar, with grey for a draw |
| Where the ball sits | Further into a team's attacking half the more the market backs it |
| Floodlights on, crowd jumping | The match is in play |
| A yellow flag | You hold a seat on that side |
| Fireworks | The score just changed |

<p>
  <img src="docs/court.png" alt="An NBA game in its first quarter, with a flag on the Pacers end" width="520" />
  <img src="docs/phone.png" alt="Front Row on a phone" width="240" />
</p>

Soccer, basketball, tennis, American football and hockey each have their own pitch. Stands and end zones take the teams' real colours from the feed.

## Three ways to play

| | Devnet | Practice | Real money |
| --- | --- | --- | --- |
| Where trades happen | Solana devnet, on pm-AMM | Nowhere, it is a ledger in your browser | Solana mainnet, through Jupiter |
| Wallet | Made for you in the browser | None | Phantom, Solflare or any Wallet Standard wallet |
| What you stake | 1,000 test USDC | 1,000 play chips | USDC, $5 minimum |
| Prices | Each side's own pm-AMM pool, opened at Jupiter's price | Live Jupiter asks and bids | Live Jupiter asks and bids |
| Settlement | On chain, from the real result | Checked against the real result | On chain, $1 per winning contract |

New visitors start on devnet. If devnet does not answer, the app drops to practice and says so. The static mirror on GitHub Pages starts on practice and leaves devnet out.

## How it uses Solana

![The Jupiter Prediction API feeds the Front Row server, which sends the match board to the browser and opens and settles markets on pm-AMM on devnet. The browser signs swaps to pm-AMM with its own wallet, and orders to Jupiter on mainnet with Phantom or Solflare.](docs/architecture.svg)

Scores, clocks and real-world prices for every mode come from the [Jupiter Prediction API](https://developers.jup.ag/docs/prediction).

### Devnet: pm-AMM

Devnet trades run on [pm-AMM](https://predict-pm-amm.dev), an open prediction-market program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`).

1. On first visit the browser creates a keypair and keeps it in local storage. The pm-AMM faucet sends it 1,000 test USDC and Front Row's server sends 0.02 devnet SOL for fees. If the faucet has hit its daily cap, the server lends 50 test USDC from its own balance.
2. The first time anyone buys a side, the browser wallet signs a request and the server opens a pm-AMM market for it, named `FR|<Jupiter market id>`, seeded with 60 test USDC and priced at Jupiter's current ask. YES on that market means the side wins. Markets are found again by name, so there is no database.
3. A buy is a `swap` from test USDC to YES tokens, signed in the browser by the visitor's wallet. Cash-out is the swap back. Both show up in the feed with a Solana Explorer link.
4. When a market's trading window closes, the server reads the result from Jupiter and calls `resolveMarket`. Holders of the winning side claim one test dollar per token. The server then takes its seed liquidity back out of the settled market and uses it for the next one.

The server wallet only holds devnet SOL, but an empty one would stop the mode working, so its two spending routes are rationed. Opening a market needs a fresh signature from a wallet that holds test USDC, and both routes are limited per wallet, per address and per hour. Below 1 SOL the server stops opening markets and keeps the rest for settling the open ones.

A devnet pool's price moves only when someone trades in it, so it drifts away from the real odds shown on the scoreboard. That is expected for test liquidity.

### Mainnet: Jupiter

1. `POST /orders` returns an unsigned Solana transaction for the chosen side and stake.
2. The wallet signs it in the browser. Front Row never holds a key or the user's funds.
3. `POST /execute` lands the transaction, and `GET /orders/status/{orderPubkey}` reports the fill.
4. `GET /positions` feeds "Your seats". `DELETE /positions/{pubkey}` builds the cash-out and `POST /positions/{pubkey}/claim` builds the payout claim.

## Run it

You need Node.js 20 or newer and pnpm.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. Practice and real-money modes need no setup.

Devnet mode needs one devnet-only keypair on the server, with some devnet SOL from https://faucet.solana.com. Copy `.env.example` to `.env.local` and set `DEVNET_BUILDER_KEY`. Without it the app falls back to practice.

To host it on your own server, `STANDALONE=1 pnpm build` writes a self-contained Node server to `.next-vps/standalone`. Copy `.next-vps/static` and `public` into it and run `node server.js` behind a reverse proxy, with `TRUSTED_PROXY_HOPS` set to the number of proxies in front.

Every setting is optional:

| Variable | What it is for |
| --- | --- |
| `DEVNET_BUILDER_KEY` | Devnet-only keypair that opens and settles the test markets and gives new players SOL for fees |
| `DEVNET_RPC_URL`, `NEXT_PUBLIC_DEVNET_RPC_URL` | Devnet RPC endpoints. The default is the public one, which rate-limits |
| `JUP_API_KEY` | Raises the rate limit on the server-side match board. It stays on the server |
| `NEXT_PUBLIC_RPC_URL` | Mainnet RPC used to send payout claims |
| `TRUSTED_PROXY_HOPS` | Only when self-hosting behind your own reverse proxies. Leave empty on Vercel |

## Where things are

| Path | What is in it |
| --- | --- |
| `src/lib/board.ts` | Turns Jupiter events and scores into the board of up to nine matches |
| `src/lib/board-source.ts` | The cached reader of Jupiter's event lists, used by the server and by the static copy |
| `src/lib/server/board.ts` | The server's copy of the board, and match results for settlement |
| `src/lib/devnet.ts` | The browser wallet and the devnet buy, cash-out and claim |
| `src/lib/server/devnet.ts` | Opening and settling pm-AMM markets, and funding new players |
| `src/lib/server/limits.ts` | Rate limits for the two routes that spend the server's devnet SOL |
| `src/lib/jup.ts` | Browser client for Jupiter orders, positions and claims |
| `src/lib/ledger.ts` | The practice ledger |
| `src/lib/hooks.ts` | Polling, the three trading paths, and the list of seats |
| `src/components/scene/` | The 3D world: islands, stands, crowd, ball, flag and fireworks |
| `src/components/hud/` | The ticket, seats, scoreboard, match strip, feed and top bar |
| `src/app/api/` | `board`, `devnet/markets`, `devnet/market` and `devnet/fund` |
| `scripts/e2e.mjs` | The browser checks |
| `.github/workflows/pages.yml` | Builds the static copy and deploys it to GitHub Pages |

## How it was checked

```bash
pnpm test                    # 41 unit tests
pnpm e2e                     # 28 browser checks, with the app running
FRONTROW_DEVNET=1 pnpm e2e   # 8 more that trade on devnet
```

The unit tests cover board building against a saved Jupiter response, score parsing for soccer and tennis, the practice ledger, how devnet holdings become seats, and the rate limiter.

The browser checks drive headless Chrome through four runs:

- Devnet: a new visitor gets a funded wallet, buys $5 of a side, sees the seat, and cashes out. The check looks both transactions up on devnet and confirms they landed without error.
- Practice: buy, see the seat, reload, cash out, and compare the chip balance to the cent.
- Real mode against the live Jupiter API with an empty test wallet: the wallet connects, positions load, the order reaches Jupiter, Jupiter refuses it for lack of funds, and the app says so in plain words without asking for a signature.
- Real mode with Jupiter's order endpoints replaced by stand-ins shaped like its documented responses: the order carries the right owner, market, side, stake and mint; the wallet signs once; the signature verifies against the wallet's key; the position shows up as a seat; cash-out does the same in reverse.

On the live copy, on 8 December: a new visitor received a funded devnet wallet while the pm-AMM faucet was at its daily cap, and a buy and a cash-out from a test wallet both landed on devnet without error.

Settlement was checked separately on devnet: a five-minute market named after a Jupiter market that had already resolved was opened, bought into, left to close, settled by the app's server from Jupiter's result, and claimed. The demo video shows that claim.

## Not done yet

- No mainnet trade has been placed with real funds. The stand-in run proves this app's side of the Jupiter exchange, not Jupiter's.
- The live copy runs on one small VPS. Its rate limits are kept in memory, so they reset when the server restarts.
- New players get 1,000 test USDC from the pm-AMM faucet. When that faucet has hit its daily cap they get 50 from this app's server instead, and only while the server can spare it.
- Devnet markets have thin test liquidity, so a $50 buy moves the price a long way.
- Devnet mode reads the public devnet RPC, which rate-limits. A busy day would need a dedicated endpoint.
- The mainnet payout claim has no browser check.
- Jupiter rejects mainnet buy orders from US, South Korean and Australian IP addresses. Devnet and practice work everywhere.
- Only the match-winner market of each event is shown. Spreads, totals and props are left out on purpose.

## For judges

The hackathon judges four things. This is where each one is answered.

| Criterion | Where to look |
| --- | --- |
| A real user and problem | [The problem](#the-problem). The brief comes from Solana's own Request for Startups |
| A working end-to-end demo | The [demo video](https://drive.google.com/file/d/1uLPUSbcFawe2XCzLe8dHdSZH4FqnoQQ5/view) buys, cashes out, settles and claims on devnet, and opens one buy on Solana Explorer. `FRONTROW_DEVNET=1 pnpm e2e` repeats the buy and cash-out and looks both transactions up on chain |
| A reason it belongs on Solana | [How it uses Solana](#how-it-uses-solana). Both market layers it trades on, pm-AMM and Jupiter's prediction markets, are Solana programs, so the app needed no contract of its own |
| Quality of execution | [How it was checked](#how-it-was-checked) and [Not done yet](#not-done-yet) |

The repository started from `create-next-app` on 8 December 2026. All game, data and trading code was written after that, during the hackathon.

## Built with

Next.js 16, React 19, three.js through React Three Fiber and drei, anime.js, zustand, `@pm-amm/sdk` with Anchor, Solana web3.js and wallet adapter, Tailwind CSS, Vitest and Playwright. Type is Archivo and Doto from Google Fonts.

`src/lib/pmamm/helpers.ts` is copied unchanged from the pm-AMM hackathon kit, and the browser wallet in `src/lib/devnet.ts` follows that kit's burner-wallet pattern.

The stadiums are built from primitives in code. Pitch markings and the stadium screen are painted on canvases at run time. There are no 3D model files in the repository.
