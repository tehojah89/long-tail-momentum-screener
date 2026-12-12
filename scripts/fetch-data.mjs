// Fetches real CoinGecko data and builds docs/data/data.json.
//
// Usage:
//   COINGECKO_PRO_API_KEY=<redacted> node scripts/fetch-data.mjs
//   COINGECKO_API_KEY=<redacted>     node scripts/fetch-data.mjs  (demo key)
//   node scripts/fetch-data.mjs                                  (keyless, pools skipped)
//
// Keys are read from environment variables ONLY — never commit a key.
// See .env.example for the placeholder format.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATEGORY, MIN_MARKET_CAP_USD, MAX_MARKET_CAP_USD, MIN_VOLUME_24H_USD,
  EXCLUDED_SYMBOLS, EXCLUDED_ID_PATTERNS, SCORE_WEIGHTS,
} from "./config.mjs";

const DEMO_KEY = process.env.COINGECKO_API_KEY || "";
const PRO_KEY = process.env.COINGECKO_PRO_API_KEY || "";
const BASE = PRO_KEY ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "data");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Accept: "application/json" };
if (PRO_KEY) headers["x-cg-pro-api-key"] = PRO_KEY;
else if (DEMO_KEY) headers["x-cg-demo-api-key"] = DEMO_KEY;

async function cg(path, retries = 3) {
  for (let a = 0; a <= retries; a++) {
    const res = await fetch(`${BASE}${path}`, { headers });
    if (res.ok) return res.json();
    if (res.status === 429 && a < retries) { await sleep(30000 * (a + 1)); continue; }
    const body = await res.text().catch(() => "");
    const e = new Error(`CoinGecko ${res.status} on ${path}: ${body.slice(0, 160)}`);
    e.status = res.status; throw e;
  }
}
const r2 = (n) => (n == null || !isFinite(n) ? null : Math.round(n * 100) / 100);

// Percentile rank (0-100) of value v within sorted array; null-safe.
function pctRank(sorted, v) {
  if (v == null || !sorted.length) return null;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; }
  return Math.round((lo / Math.max(1, sorted.length - 1)) * 1000) / 10;
}

function normalizePool(p) {
  const a = p.attributes || {};
  return {
    name: a.name ?? null,
    base_symbol: (a.name || "").split("/")[0].trim().toUpperCase() || null,
    pool_address: a.address ?? p.id,
    dex: p.relationships?.dex?.data?.id ?? null,
    price_usd: a.base_token_price_usd ? Number(a.base_token_price_usd) : null,
    liquidity_usd: a.reserve_in_usd ? Number(a.reserve_in_usd) : null,
    volume_24h_usd: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : null,
    price_change_24h: a.price_change_percentage?.h24 ? Number(a.price_change_percentage.h24) : null,
    txns_24h: (a.transactions?.h24?.buys ?? 0) + (a.transactions?.h24?.sells ?? 0) || null,
    url: `https://www.geckoterminal.com/solana/pools/${a.address ?? p.id}`,
  };
}

async function main() {
  const now = Date.now();
  console.log(`Fetching at ${new Date(now).toISOString()} (key: ${PRO_KEY ? "pro" : DEMO_KEY ? "demo" : "none"})`);

  // 1) Solana ecosystem markets (2 pages = up to 500 coins).
  console.log("1/4 markets (solana-ecosystem)…");
  let markets = [];
  for (const page of [1, 2]) {
    const rows = await cg(`/coins/markets?vs_currency=usd&category=${CATEGORY}&order=market_cap_desc&per_page=250&page=${page}&sparkline=true&price_change_percentage=24h,7d,30d`);
    markets.push(...rows);
    if (rows.length < 250) break;
    await sleep(PRO_KEY ? 400 : 6000);
  }
  console.log(`  ${markets.length} coins in category`);

  // 2) Filter to the long tail: small/mid cap, liquid enough, no stables/wrapped.
  const universe = markets.filter((m) =>
    m.market_cap >= MIN_MARKET_CAP_USD && m.market_cap <= MAX_MARKET_CAP_USD &&
    (m.total_volume || 0) >= MIN_VOLUME_24H_USD &&
    m.current_price > 0 &&
    !EXCLUDED_SYMBOLS.has((m.symbol || "").toLowerCase()) &&
    !EXCLUDED_ID_PATTERNS.some((re) => re.test(m.id) || re.test(m.name || ""))
  );
  console.log(`  ${universe.length} coins pass long-tail filters`);

  // 3) On-chain Solana pools: trending + megafilter (top volume), for liquidity.
  console.log("2/4 on-chain pools…");
  let pools = [], poolsNote = null, trending = [];
  if (PRO_KEY || DEMO_KEY) {
    try {
      const t = await cg("/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1");
      trending = (t.data || []).map(normalizePool);
      pools.push(...trending);
      console.log(`  ${trending.length} trending pools`);
    } catch (e) { poolsNote = `Trending pools unavailable (${e.status}).`; console.log("  ⚠", poolsNote); }
  }
  if (PRO_KEY) {
    for (let page = 1; page <= 10; page++) {
      try {
        const res = await cg(`/onchain/pools/megafilter?networks=solana&min_h24_volume_usd=100000&page=${page}`);
        const rows = (res.data || []).map(normalizePool);
        pools.push(...rows);
        console.log(`  megafilter page ${page}: ${rows.length} pools`);
        if (!rows.length) break;
      } catch (e) { console.log(`  ⚠ megafilter page ${page}: ${e.message.slice(0, 100)}`); break; }
      await sleep(400);
    }
  } else if (!poolsNote) {
    poolsNote = "Pool liquidity needs a CoinGecko API key (megafilter is Pro/Analyst) — re-run with COINGECKO_PRO_API_KEY set.";
  }
  // Dedupe pools by address, keep highest liquidity record.
  const poolByAddr = new Map();
  for (const p of pools) if (p.pool_address && (!poolByAddr.has(p.pool_address) || (p.liquidity_usd || 0) > (poolByAddr.get(p.pool_address).liquidity_usd || 0))) poolByAddr.set(p.pool_address, p);
  pools = [...poolByAddr.values()];

  // Match a pool to a coin: same base symbol AND pool price within 2x of the
  // coin price (guards against symbol collisions). Best = deepest liquidity.
  function matchPool(coin) {
    const sym = (coin.symbol || "").toUpperCase();
    const cands = pools.filter((p) => p.base_symbol === sym && p.liquidity_usd > 0 && p.price_usd > 0 &&
      p.price_usd / coin.current_price > 0.5 && p.price_usd / coin.current_price < 2);
    return cands.sort((a, b) => b.liquidity_usd - a.liquidity_usd)[0] || null;
  }

  // 4) Build coin rows, then percentile-rank every component and score.
  console.log("3/4 scoring…");
  const coins = universe.map((m) => {
    const pool = matchPool(m);
    const spark = m.sparkline_in_7d?.price || [];
    return {
      id: m.id, symbol: (m.symbol || "").toUpperCase(), name: m.name, image: m.image,
      price: m.current_price, market_cap: m.market_cap, market_cap_rank: m.market_cap_rank,
      volume_24h: m.total_volume,
      volume_to_mcap: m.market_cap ? Math.round((m.total_volume / m.market_cap) * 10000) / 10000 : null,
      change_24h: r2(m.price_change_percentage_24h),
      change_7d: r2(m.price_change_percentage_7d_in_currency),
      change_30d: r2(m.price_change_percentage_30d_in_currency),
      pool_liquidity_usd: pool?.liquidity_usd ?? null,
      pool: pool ? { name: pool.name, dex: pool.dex, volume_24h_usd: pool.volume_24h_usd, url: pool.url } : null,
      sparkline_7d: spark.filter((_, i) => i % 4 === 0 || i === spark.length - 1).map((v) => Number(v.toPrecision(6))),
    };
  });
  const sortedOf = (key) => coins.map((c) => c[key]).filter((v) => v != null).sort((a, b) => a - b);
  const dist = {
    change_24h: sortedOf("change_24h"), change_7d: sortedOf("change_7d"),
    volume_24h: sortedOf("volume_24h"), volume_to_mcap: sortedOf("volume_to_mcap"),
    pool_liquidity: sortedOf("pool_liquidity_usd"),
  };
  for (const c of coins) {
    c.components = {
      change_24h: pctRank(dist.change_24h, c.change_24h),
      change_7d: pctRank(dist.change_7d, c.change_7d),
      volume_24h: pctRank(dist.volume_24h, c.volume_24h),
      volume_to_mcap: pctRank(dist.volume_to_mcap, c.volume_to_mcap),
      pool_liquidity: pctRank(dist.pool_liquidity, c.pool_liquidity_usd),
    };
    let wsum = 0, total = 0;
    for (const [k, w] of Object.entries(SCORE_WEIGHTS)) {
      if (c.components[k] != null) { total += c.components[k] * w; wsum += w; }
    }
    c.momentum_score = wsum ? Math.round((total / wsum) * 10) / 10 : null;
  }
  coins.sort((a, b) => (b.momentum_score ?? -1) - (a.momentum_score ?? -1));
  coins.forEach((c, i) => (c.rank = i + 1));

  const topPools = pools.filter((p) => p.volume_24h_usd != null)
    .sort((a, b) => b.volume_24h_usd - a.volume_24h_usd).slice(0, 10);
  const matched = coins.filter((c) => c.pool_liquidity_usd != null).length;
  const dateStr = new Date(now).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  const data = {
    generated_at: new Date(now).toISOString(),
    generated_at_label: dateStr,
    source: PRO_KEY ? "CoinGecko Pro API (pro-api.coingecko.com/api/v3)" : "CoinGecko API (api.coingecko.com/api/v3)",
    attribution: "Data by CoinGecko",
    universe: {
      category: CATEGORY, category_coins: markets.length, screened: coins.length,
      min_market_cap_usd: MIN_MARKET_CAP_USD, max_market_cap_usd: MAX_MARKET_CAP_USD,
      min_volume_24h_usd: MIN_VOLUME_24H_USD, pool_liquidity_matched: matched,
    },
    score_weights: SCORE_WEIGHTS,
    totals: {
      market_cap: coins.reduce((s, c) => s + (c.market_cap || 0), 0),
      volume_24h: coins.reduce((s, c) => s + (c.volume_24h || 0), 0),
      gainers_24h: coins.filter((c) => (c.change_24h ?? 0) > 0).length,
      median_change_7d: r2(dist.change_7d[Math.floor(dist.change_7d.length / 2)] ?? null),
    },
    coins,
    trending_pools: trending.slice(0, 10),
    top_pools: topPools,
    pools_note: poolsNote,
  };
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, "data.json"), JSON.stringify(data, null, 2));
  console.log(`4/4 wrote docs/data/data.json — ${coins.length} coins, ${matched} with matched pool liquidity`);
  console.log("Top 5:", coins.slice(0, 5).map((c) => `${c.symbol} ${c.momentum_score}`).join(", "));
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
