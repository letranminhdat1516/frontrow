# Front Row

One live screen for every match you have money on.

![Front Row in devnet mode with two seats held: Barcelona to beat Manchester City, and the Pacers to beat the Heat](docs/front-row.png)

Front Row is a game-day view for Solana prediction markets. Each match on the board is a small 3D stadium floating over the clouds. The score and the clock come from the live feed, the crowd is coloured by each side's price, and a yellow flag stands on the pitch wherever you hold a position. You buy a side or cash out with one tap, and the trade lands on Solana.

Open it and you are trading on Solana devnet within about ten seconds. The app makes a wallet for you in the browser, fills it with test USDC, and every buy after that is a real transaction you can open on Solana Explorer. Nothing is installed and nothing is at stake.

Built for the Solana "Perps and Prediction Markets" hackathon, December 2026.

## The problem

A fan who bets on three or four matches in one evening has those positions spread over a list of rows. Following them means opening each market in turn, and the score is somewhere else again.

Solana's November 2026 Request for Startups asked for a "game-day mode for prediction markets": one live screen that gathers a fan's positions across several matches, built on a market layer that already exists. Front Row is that screen.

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

## What you can do

- Watch up to nine matches at once: the ones in play, plus the biggest games about to start. Click an island, use the strip at the bottom, or press the left and right arrow keys.
- Buy a side from the yellow ticket. Stakes are $5, $10, $25 or $50, and the ticket shows what you get if you are right before you commit.
- See every position in "Your seats": what it cost, what it sells for now, and what it pays on a win.
- Cash out any seat at the current price, or claim it once the match is settled.

## Three ways to play

| | Devnet | Practice | Real money |
| --- | --- | --- | --- |
| Where trades happen | Solana devnet, on pm-AMM | Nowhere, it is a ledger in your browser | Solana mainnet, through Jupiter |
| Wallet | Made for you in the browser | None | Phantom, Solflare or any Wallet Standard wallet |
| What you stake | 1,000 test USDC | 1,000 play chips | USDC, $5 minimum |
| Prices | Each side's own pm-AMM pool, opened at Jupiter's price | Live Jupiter asks and bids | Live Jupiter asks and bids |
| Settlement | On chain, from the real result | Checked against the real result | On chain, $1 per winning contract |

New visitors start on devnet. If devnet does not answer, the app drops to practice and says so.

## How it uses Solana

Scores, clocks and real-world prices for every mode come from the [Jupiter Prediction API](https://developers.jup.ag/docs/prediction).

### Devnet: pm-AMM

Devnet trades run on [pm-AMM](https://predict-pm-amm.dev), an open prediction-market program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`).

1. On first visit the browser creates a keypair and keeps it in local storage. The pm-AMM faucet sends it 1,000 test USDC and Front Row's server sends 0.02 devnet SOL for fees.
2. The first time anyone buys a side, the browser wallet signs a request and the server opens a pm-AMM market for it, named `FR|<Jupiter market id>`, seeded with 60 test USDC and priced at Jupiter's current ask. YES on that market means the side wins. Markets are found again by name, so there is no database.
3. A buy is a `swap` from test USDC to YES tokens, signed in the browser by the visitor's wallet. Cash-out is the swap back. Both show up in the feed with a Solana Explorer link.
4. When a market's trading window closes, the server reads the result from Jupiter and calls `resolveMarket`. Holders of the winning side claim one test dollar per token.

The server wallet only holds devnet SOL, but an empty one would stop the mode working, so its two spending routes are rationed. Opening a market needs a fresh signature from a wallet that holds test USDC, and both routes are limited per wallet, per address and per hour. Below 1 SOL the server stops opening markets and keeps the rest for settling the open ones.

A devnet pool's price moves only when someone trades in it, so it drifts away from the real odds shown on the scoreboard. That is expected for test liquidity.

### Mainnet: Jupiter

1. `POST /orders` returns an unsigned Solana transaction for the chosen side and stake.
2. The wallet signs it in the browser. Front Row never holds a key or the user's funds.
3. `POST /execute` lands the transaction, and `GET /orders/status/{orderPubkey}` reports the fill.
4. `GET /positions` feeds "Your seats". `DELETE /positions/{pubkey}` builds the cash-out and `POST /positions/{pubkey}/claim` builds the payout claim.

## Run it

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. Practice and real-money modes need no setup.

Devnet mode needs one devnet-only keypair on the server, with some devnet SOL from https://faucet.solana.com. Put it in `.env.local` as `DEVNET_BUILDER_KEY` (see `.env.example`). Without it the app falls back to practice.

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

Settlement was checked separately on devnet: a five-minute market named after a Jupiter market that had already resolved was opened, bought into, left to close, settled by the app's server from Jupiter's result, and claimed.

## Not done yet

- No mainnet trade has been placed with real funds. The stand-in run proves this app's side of the Jupiter exchange, not Jupiter's.
- Devnet markets have thin test liquidity, so a $50 buy moves the price a long way.
- Devnet mode reads the public devnet RPC, which rate-limits. A busy day would need a dedicated endpoint.
- The mainnet payout claim has no browser check.
- Jupiter rejects mainnet buy orders from US, South Korean and Australian IP addresses. Devnet and practice work everywhere.
- Only the match-winner market of each event is shown. Spreads, totals and props are left out on purpose.

## Built with

Next.js 16, React 19, three.js through React Three Fiber and drei, anime.js, zustand, `@pm-amm/sdk` with Anchor, Solana web3.js and wallet adapter, Tailwind CSS, Vitest and Playwright. Type is Archivo and Doto from Google Fonts.

`src/lib/pmamm/helpers.ts` is copied unchanged from the pm-AMM hackathon kit, and the browser wallet in `src/lib/devnet.ts` follows that kit's burner-wallet pattern.

The stadiums are built from primitives in code. Pitch markings and the stadium screen are painted on canvases at run time. There are no 3D model files in the repository.

## Built during the hackathon

The repository started from `create-next-app` on 8 December 2026. All game, data and trading code was written after that.
