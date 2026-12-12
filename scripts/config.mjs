// Universe definition for the Solana Long-Tail Momentum Screener.
// We start from CoinGecko's "solana-ecosystem" category, then keep only
// small/mid-cap coins: the long tail where momentum actually moves first.
// Stablecoins, wrapped/bridged assets and liquid-staking receipts are
// excluded — their price action says nothing about momentum.
export const CATEGORY = "solana-ecosystem";
export const MIN_MARKET_CAP_USD = 5_000_000; // $5M floor (below = illiquid noise)
export const MAX_MARKET_CAP_USD = 3_000_000_000; // $3B cap (above = large cap)
export const MIN_VOLUME_24H_USD = 100_000;

export const EXCLUDED_SYMBOLS = new Set([
  // stablecoins
  "usdt","usdc","usds","dai","usde","usdd","pyusd","fdusd","tusd","usdp","gusd",
  "eurc","usdx","usdy","usdg","usdt0","usd1","usdf","usdc.e","usdt.e",
  // wrapped / bridged
  "wbtc","cbbtc","weth","steth","wsteth","weeth","ezeth","rseth","solvbtc",
  "lbtc","tbtc","btcb","wbnb","wmatic","wavax","wftm","wnear","wtrx",
  // liquid staking receipts (track SOL, not momentum)
  "msol","jitosol","bsol","st sol","stsol","jupsol","lsol","csol","hsol",
  "inf","scnsol","bnsol","jsol","vsol","dcsol","edgesol","eversol","pwrsol",
  "cgsol","ksol","pksol","bbitsol",
]);

export const EXCLUDED_ID_PATTERNS = [
  /stable/i, /wrapped/i, /bridged/i, /liquid-staking/i, /staked-sol/i,
];

// Momentum score weights (percentile ranks across the screened universe).
export const SCORE_WEIGHTS = {
  change_24h: 0.20,
  change_7d: 0.25,
  volume_24h: 0.15,
  volume_to_mcap: 0.20,
  pool_liquidity: 0.20, // redistributed proportionally when no pool matches
};
