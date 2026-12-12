# Solana Long-Tail Momentum Screener

Rank **small/mid-cap Solana ecosystem coins by momentum score** — 24h/7d price change, volume, volume/market-cap turnover and on-chain pool liquidity — from real [CoinGecko](https://www.coingecko.com/) data, then **paper-trade the ranking with a virtual $10,000**.

Built for the Superteam Earn Long Tail hackathon, **Trading & Financial Markets** track (deadline 15 Dec 2026).

**Live demo:** https://tehojah89.github.io/long-tail-momentum-screener/

## What it does

- **Screens the long tail:** starts from CoinGecko's `solana-ecosystem` category (500 coins), keeps $5M–$3B market cap with ≥$100k 24h volume, and excludes stablecoins, wrapped/bridged assets and liquid-staking receipts. The Dec 12, 2026 snapshot screens **233 coins** (~$24.3B combined, ~$1.66B 24h volume).
- **Momentum score (0–100):** each coin is percentile-ranked across the screened universe on five components — 7d change (25%), 24h change (20%), volume/market-cap ratio (20%), on-chain pool liquidity (20%), 24h volume (15%) — then combined with those fixed weights. A 90 means "beats ~90% of the long tail", a relative rank, not a prediction.
- **Pool liquidity is real on-chain data:** the deepest matched Solana DEX pool (reserve in USD) from CoinGecko's trending-pools + megafilter endpoints. A pool only counts if its base symbol matches *and* its price is within 2× the coin price (symbol-collision guard). No match → the liquidity weight is redistributed, never invented. 44 of 233 coins matched in the current snapshot.
- **Sortable screener table** with search, market-cap chips, "has pool liquidity" filter and 7d sparklines.
- **Paper-trading simulator:** virtual $10,000, buy/sell any screened coin at snapshot prices, live portfolio value + P&L, holdings with average entry, full trade history — persisted in `localStorage`. Refresh the data snapshot and holdings re-price against it. No wallet, no real money.
- Every number on the page comes from `docs/data/data.json`, generated from the live CoinGecko API. Nothing is fabricated. **Data: CoinGecko**, with the snapshot timestamp shown in the header.

## Screenshots

![Overview — KPIs and top-5 momentum](docs/screenshots/overview.png)

![Sortable momentum screener](docs/screenshots/screener.png)

![Paper-trading panel with holdings](docs/screenshots/paper-trading.png)

![How the momentum score works](docs/screenshots/score-explained.png)

![Trending and top-volume Solana pools](docs/screenshots/pools.png)

## Quick start

```bash
git clone https://github.com/tehojah89/long-tail-momentum-screener.git
cd long-tail-momentum-screener
# No dependencies — plain Node.js 18+ is enough.
npm run fetch     # fetch fresh CoinGecko data -> docs/data/data.json
npm run serve     # serve locally at http://localhost:8080
```

## Setup

1. **Node.js 18+** (built-in `fetch`; zero npm packages).
2. **(Optional but recommended) CoinGecko API key.** The markets snapshot works keyless on the free Demo API, but on-chain pool liquidity needs a key, and the megafilter endpoint is Pro/Analyst-only:
   ```bash
   cp .env.example .env   # placeholder format — never commit a real key
   export COINGECKO_PRO_API_KEY=<redacted>   # Pro/Analyst: pro-api.coingecko.com
   # or: export COINGECKO_API_KEY=<redacted> # free Demo key
   npm run fetch
   ```
   Keys are read from environment variables only and are never written to any file.
3. Re-run `npm run fetch` any time for a fresh snapshot; the paper portfolio in your browser re-prices automatically.

## How CoinGecko API is used

| Endpoint | Purpose |
|---|---|
| `GET /coins/markets?category=solana-ecosystem&price_change_percentage=24h,7d,30d&sparkline=true` | The universe: price, market cap, volume, 24h/7d/30d changes and 7d sparkline for up to 500 Solana-ecosystem coins (2 calls). Filtered + scored locally. |
| `GET /onchain/networks/solana/trending_pools` | Trending Solana DEX pools — liquidity (reserve USD), volume, price change (1 call, needs a key). |
| `GET /onchain/pools/megafilter?networks=solana&min_h24_volume_usd=100000` | **Pro/Analyst exclusive.** Top Solana pools by 24h volume across 10 pages (~200 pools) — the pool-liquidity source matched back to screened coins. |

With a Pro/Analyst key the script uses the Pro host (`pro-api.coingecko.com/api/v3`) with the `x-cg-pro-api-key` header; with a Demo key, the public host with `x-cg-demo-api-key`; keyless, pool sections are skipped cleanly and the liquidity weight redistributes. 429s are retried with backoff.

Why percentile ranks instead of raw values? Long-tail coins move ±50% in a day and turnover spans orders of magnitude — raw weighted sums would be dominated by one outlier. Percentiles make the five components comparable and the score explainable coin-by-coin (the top-5 cards show every component bar).

## How Solana is used

1. **The universe is Solana's long tail** — small/mid-cap Solana-ecosystem coins, where momentum rotations actually start, instead of SOL and stablecoins.
2. **On-chain liquidity** comes from real Solana DEX pools (Raydium, Orca, PumpSwap, Meteora…) via CoinGecko's on-chain API, matched to coins with a price sanity check.
3. **The trading loop is Solana-native:** spot the momentum, check the pool can absorb size, paper-trade it — the exact pre-trade workflow for Solana long-tail trading, minus the risk.

## Project structure

```
scripts/
  config.mjs          universe filters, exclusions, score weights
  fetch-data.mjs      CoinGecko -> docs/data/data.json (scoring included)
docs/
  index.html          screener + paper-trading UI
  app.js              renders data.json, runs the simulator (localStorage)
  styles.css
  data/data.json      generated snapshot (re-run fetch to refresh)
  screenshots/        README screenshots (1280×720)
```

## Deploy

Static site in `docs/` — GitHub Pages serves it directly (Settings → Pages → Deploy from branch → `main`, folder `/docs`).

## Attribution

Data: [CoinGecko](https://www.coingecko.com/). Not affiliated with CoinGecko or Superteam. Not financial advice — momentum cuts both ways, which is why the money is virtual.

## License

MIT — see [LICENSE](LICENSE).
