# Front Row

One live screen for every match you have money on.

![Front Row with two seats held: a soccer match at half time and an NBA game about to start](docs/front-row.png)

Front Row is a game-day view for Solana prediction markets. Each match on the board is a small 3D stadium floating over the clouds. The score and the clock come from the live feed, the crowd is coloured by each side's price, and a yellow flag stands on the pitch wherever you hold a position. You buy a side or cash out with one tap, and the trade settles on Solana through the Jupiter Prediction API.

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
  <img src="docs/court.png" alt="An NBA game four minutes before tip-off, with a flag on the Pacers end" width="520" />
  <img src="docs/phone.png" alt="Front Row on a phone" width="240" />
</p>

Soccer, basketball, tennis, American football and hockey each have their own pitch. Stands and end zones take the teams' real colours from the feed.

## What you can do

- Watch up to nine matches at once: the ones in play, plus the biggest games about to start. Click an island, use the strip at the bottom, or press the left and right arrow keys.
- Buy a side from the yellow ticket. Stakes are $5, $10, $25 or $50, and the ticket shows what you get if you are right before you commit.
- See every position in "Your seats": what it cost, what it sells for now, and what it pays on a win.
- Cash out any seat at the current bid.

## Practice or real money

| | Practice | Real money |
| --- | --- | --- |
| Needs a wallet | No | Phantom, Solflare or any Wallet Standard wallet |
| What you stake | 1,000 play chips, kept in your browser | USDC on Solana mainnet, $5 minimum |
| Prices | Live Jupiter asks and bids | Live Jupiter asks and bids |
| Settlement | Checked against the market's real result | On-chain, $1 per winning contract |

Practice mode is there so anyone can open the link and be playing ten seconds later, with no wallet and nothing to lose.

## How it uses Solana

Markets, prices, scores and positions come from the [Jupiter Prediction API](https://developers.jup.ag/docs/prediction), which brings Polymarket liquidity onto Solana.

1. `POST /orders` returns an unsigned Solana transaction for the chosen side and stake.
2. The wallet signs it in the browser. Front Row never holds a key or the user's funds.
3. `POST /execute` lands the transaction, and `GET /orders/status/{orderPubkey}` reports the fill.
4. `GET /positions` feeds "Your seats". `DELETE /positions/{pubkey}` builds the cash-out and `POST /positions/{pubkey}/claim` builds the payout claim.

Order calls go straight from the visitor's browser to Jupiter. The match board goes through one cached server route, `/api/board`, because the raw event lists are about 2 MB each.

## Run it

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. No API key is needed. Optional settings are in `.env.example`.

## How it was checked

```bash
pnpm test    # 24 unit tests
pnpm e2e     # 28 browser checks, with the app running
```

The unit tests cover board building against a saved Jupiter response, score parsing for soccer and tennis, and the practice ledger.

The browser checks drive headless Chrome through three runs:

- Practice: buy, see the seat, reload, cash out, and compare the chip balance to the cent.
- Real mode against the live Jupiter API with an empty test wallet: the wallet is listed and connects, positions load, the order reaches Jupiter, Jupiter refuses it for lack of funds, and the app says so in plain words without asking for a signature.
- Real mode with Jupiter's order endpoints replaced by stand-ins shaped like its documented responses: the order carries the right owner, market, side, stake and mint; the wallet signs once; the signature verifies against the wallet's key; the position shows up as a seat; cash-out does the same in reverse.

## Not done yet

- No trade has been placed with real funds yet. The third run above proves this app's side of the exchange, not Jupiter's.
- The payout claim has no browser check.
- Jupiter rejects buy orders from US, South Korean and Australian IP addresses. Practice mode works everywhere.
- Only the match-winner market of each event is shown. Spreads, totals and props are left out on purpose.
- Practice chips live in local storage, so they stay on the device they were won on.

## Built with

Next.js 16, React 19, three.js through React Three Fiber and drei, anime.js, zustand, Solana wallet adapter, Tailwind CSS, Vitest and Playwright. Type is Archivo and Doto from Google Fonts.

The stadiums are built from primitives in code. Pitch markings and the stadium screen are painted on canvases at run time. There are no 3D model files in the repository.

## Built during the hackathon

The repository started from `create-next-app` on 8 December 2026. All game, data and trading code was written after that.
