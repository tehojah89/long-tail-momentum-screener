// Solana Long-Tail Momentum Screener — renders docs/data/data.json and runs
// a paper-trading simulator persisted in localStorage. No hard-coded market
// numbers: every price/score comes from the generated CoinGecko snapshot.
const $ = (s) => document.querySelector(s);
const fmtUsd = (n, d = 0) => n == null ? "—" : "$" + Intl.NumberFormat("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
const fmtCompact = (n) => n == null ? "—" : "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
const fmtPrice = (n) => n == null ? "—" : "$" + (n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(4) : n.toPrecision(3));
const fmtPct = (n) => n == null ? "—" : `<span class="${n >= 0 ? "pos" : "neg"}">${n >= 0 ? "+" : ""}${n.toFixed(1)}%</span>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let DATA = null, coinsById = {}, selectedId = null;
let sortKey = "momentum_score", sortDir = -1, showAll = false, capFilter = 0;

const LS_KEY = "solana-momentum-paper-v1";
const START_CASH = 10000;
let pf = loadPf();
function loadPf() {
  try { const p = JSON.parse(localStorage.getItem(LS_KEY)); if (p && typeof p.cash === "number") return p; } catch {}
  return { cash: START_CASH, holdings: {}, history: [] };
}
const savePf = () => localStorage.setItem(LS_KEY, JSON.stringify(pf));

function sparkline(points) {
  if (!points || points.length < 2) return "—";
  const w = 84, h = 26, min = Math.min(...points), max = Math.max(...points), rng = max - min || 1;
  const pts = points.map((v, i) => `${(i / (points.length - 1)) * w},${h - 2 - ((v - min) / rng) * (h - 4)}`).join(" ");
  const up = points[points.length - 1] >= points[0];
  return `<svg width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${up ? "#2ecc8f" : "#ff5c6c"}" stroke-width="1.6"/></svg>`;
}
const scoreBadge = (s) => `<span class="score-badge ${s >= 70 ? "" : s >= 45 ? "mid" : "low"}">${s?.toFixed(1) ?? "—"}</span>`;
const COMP_LABELS = { change_24h: "24h", change_7d: "7d", volume_24h: "Volume", volume_to_mcap: "Vol/MCap", pool_liquidity: "Pool liq." };

function renderKpis() {
  const t = DATA.totals, u = DATA.universe;
  $("#kpis").innerHTML = [
    ["Coins screened", u.screened, `of ${u.category_coins} in Solana ecosystem`],
    ["Long-tail market cap", fmtCompact(t.market_cap), "$5M–$3B, stables excluded"],
    ["24h volume", fmtCompact(t.volume_24h), `${t.gainers_24h} gainers vs ${u.screened - t.gainers_24h} losers`],
    ["Median 7d change", (t.median_change_7d >= 0 ? "+" : "") + t.median_change_7d + "%", "across the screened universe"],
    ["Pool liquidity matched", `${u.pool_liquidity_matched} coins`, "deepest Solana DEX pool each"],
  ].map(([l, v, s]) => `<div class="kpi"><span>${l}</span><strong>${v}</strong><small>${s}</small></div>`).join("");
}

function renderTop5() {
  $("#top5").innerHTML = DATA.coins.slice(0, 5).map((c) => `
    <div class="top-card" data-id="${c.id}">
      <div class="row"><img src="${esc(c.image)}" alt="" loading="lazy"><strong>${esc(c.symbol)}</strong>
      <span class="score">${c.momentum_score.toFixed(1)}</span></div>
      <div class="name">${esc(c.name)} · ${fmtPrice(c.price)} · mcap ${fmtCompact(c.market_cap)}</div>
      <div>24h ${fmtPct(c.change_24h)} · 7d ${fmtPct(c.change_7d)} · Vol/MCap ${c.volume_to_mcap?.toFixed(2) ?? "—"}</div>
      <div class="bars">${Object.entries(c.components).map(([k, v]) => `
        <div class="bar-row"><span>${COMP_LABELS[k]}</span><span class="bar"><i style="width:${v ?? 0}%"></i></span><span>${v == null ? "n/a" : Math.round(v)}</span></div>`).join("")}
      </div>
    </div>`).join("");
  document.querySelectorAll(".top-card").forEach((el) => el.onclick = () => selectCoin(el.dataset.id, true));
}

function filteredCoins() {
  const q = $("#search").value.trim().toLowerCase();
  let rows = DATA.coins.filter((c) =>
    (!q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) &&
    (!capFilter || c.market_cap < capFilter) &&
    (!$("#only-pool").checked || c.pool_liquidity_usd != null));
  rows.sort((a, b) => {
    const x = a[sortKey], y = b[sortKey];
    if (typeof x === "string") return sortDir * x.localeCompare(y);
    return sortDir * ((x ?? -Infinity) - (y ?? -Infinity));
  });
  return rows;
}

function renderTable() {
  const rows = filteredCoins();
  const shown = showAll ? rows : rows.slice(0, 100);
  $("#row-count").textContent = `Showing ${shown.length} of ${rows.length} coins (universe: ${DATA.universe.screened}). Click a row to trade it; click a column header to sort.`;
  $("#show-all").style.display = rows.length > 100 && !showAll ? "" : "none";
  $("#screen-table tbody").innerHTML = shown.map((c) => `
    <tr data-id="${c.id}" class="${c.id === selectedId ? "selected" : ""}">
      <td class="muted">${c.rank}</td>
      <td><div class="coin-cell"><img src="${esc(c.image)}" alt="" loading="lazy"><div><strong>${esc(c.symbol)}</strong><small>${esc(c.name)}</small></div></div></td>
      <td class="num">${scoreBadge(c.momentum_score)}</td>
      <td class="num">${fmtPrice(c.price)}</td>
      <td class="num">${fmtCompact(c.market_cap)}</td>
      <td class="num">${fmtPct(c.change_24h)}</td>
      <td class="num">${fmtPct(c.change_7d)}</td>
      <td class="num">${fmtCompact(c.volume_24h)}</td>
      <td class="num">${c.volume_to_mcap?.toFixed(2) ?? "—"}</td>
      <td class="num">${c.pool_liquidity_usd ? fmtCompact(c.pool_liquidity_usd) : '<span class="muted">—</span>'}</td>
      <td>${sparkline(c.sparkline_7d)}</td>
      <td><button class="chip" data-trade="${c.id}">Trade</button></td>
    </tr>`).join("");
  document.querySelectorAll("#screen-table tbody tr").forEach((tr) => tr.onclick = () => selectCoin(tr.dataset.id, false));
  document.querySelectorAll("th.sortable").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.key === sortKey);
    th.textContent = th.textContent.replace(/ [▲▼]$/, "") + (th.dataset.key === sortKey ? (sortDir === -1 ? " ▼" : " ▲") : "");
  });
}

function holdingsValue() {
  return Object.entries(pf.holdings).reduce((s, [id, h]) => s + h.qty * (coinsById[id]?.price ?? h.avgPrice), 0);
}
function renderPortfolio() {
  const hv = holdingsValue(), total = pf.cash + hv, pnl = total - START_CASH;
  $("#pf-value").textContent = fmtUsd(total, 2);
  const pnlEl = $("#pf-pnl");
  pnlEl.textContent = `${pnl >= 0 ? "+" : "−"}${fmtUsd(Math.abs(pnl), 2)} (${((pnl / START_CASH) * 100).toFixed(2)}%)`;
  pnlEl.className = pnl >= 0 ? "pos" : "neg";
  $("#pf-cash").textContent = fmtUsd(pf.cash, 2);
  $("#pf-holdings").textContent = fmtUsd(hv, 2);
  const entries = Object.entries(pf.holdings).filter(([, h]) => h.qty > 0);
  $("#holdings").innerHTML = entries.length ? entries.map(([id, h]) => {
    const c = coinsById[id], price = c?.price ?? h.avgPrice, val = h.qty * price;
    const hp = (price - h.avgPrice) * h.qty;
    return `<div class="holding" data-id="${id}"><div><strong>${esc(c?.symbol ?? id)}</strong>
      <small>${h.qty>=1000?Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(h.qty):h.qty.toPrecision(5)} @ avg ${fmtPrice(h.avgPrice)} · now ${fmtPrice(price)}</small></div>
      <div style="text-align:right"><strong>${fmtUsd(val, 2)}</strong>
      <small class="${hp >= 0 ? "pos" : "neg"}">${hp >= 0 ? "+" : "−"}${fmtUsd(Math.abs(hp), 2)}</small></div></div>`;
  }).join("") : `<p class="hint">No positions yet — buy your first momentum coin.</p>`;
  document.querySelectorAll(".holding").forEach((el) => el.onclick = () => selectCoin(el.dataset.id, false));
  $("#history").innerHTML = pf.history.slice(0, 30).map((t) =>
    `<li><strong class="${t.side === "BUY" ? "pos" : "neg"}">${t.side}</strong> ${esc(t.symbol)} — ${fmtUsd(t.usd, 2)} @ ${fmtPrice(t.price)} · ${new Date(t.at).toLocaleString()}</li>`).join("")
    || `<li>No trades yet.</li>`;
}

function selectCoin(id, scroll) {
  selectedId = id;
  const c = coinsById[id];
  if (c) $("#selected-coin").innerHTML =
    `<strong>${esc(c.symbol)}</strong> · ${esc(c.name)}<br><span class="muted">Snapshot price ${fmtPrice(c.price)} · momentum score ${c.momentum_score.toFixed(1)} (rank #${c.rank})</span>`;
  renderTable();
  if (scroll) $("#trade-panel").scrollIntoView({ behavior: "smooth", block: "center" });
}

function trade(side) {
  const msg = $("#trade-msg"); msg.className = "msg";
  const c = coinsById[selectedId];
  if (!c) { msg.textContent = "Pick a coin from the screener first."; msg.classList.add("err"); return; }
  let usd = parseFloat($("#trade-amount").value);
  if (!isFinite(usd) || usd <= 0) { msg.textContent = "Enter a USD amount above 0."; msg.classList.add("err"); return; }
  const h = pf.holdings[c.id] || { qty: 0, avgPrice: 0 };
  if (side === "BUY") {
    if (usd > pf.cash) { msg.textContent = `Not enough cash — you have ${fmtUsd(pf.cash, 2)}.`; msg.classList.add("err"); return; }
    const qty = usd / c.price;
    h.avgPrice = (h.avgPrice * h.qty + usd) / (h.qty + qty); h.qty += qty; pf.cash -= usd;
  } else {
    const held = h.qty * c.price;
    if (held <= 0) { msg.textContent = `You don't hold any ${c.symbol}.`; msg.classList.add("err"); return; }
    if (usd > held) usd = held;
    h.qty -= usd / c.price; if (h.qty < 1e-12) h.qty = 0; pf.cash += usd;
  }
  pf.holdings[c.id] = h;
  pf.history.unshift({ side, id: c.id, symbol: c.symbol, usd, price: c.price, at: new Date().toISOString() });
  savePf(); renderPortfolio();
  msg.textContent = `${side === "BUY" ? "Bought" : "Sold"} ${fmtUsd(usd, 2)} of ${c.symbol} @ ${fmtPrice(c.price)}.`;
  msg.classList.add("ok");
}

function renderPools(el, pools) {
  $(el).innerHTML = pools?.length ? pools.map((p) => `
    <div class="pool"><div><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a>
    <small>${esc(p.dex ?? "")} · liquidity ${fmtCompact(p.liquidity_usd)}</small></div>
    <div style="text-align:right"><strong>${fmtCompact(p.volume_24h_usd)}</strong>
    <small>24h vol · ${fmtPct(p.price_change_24h)}</small></div></div>`).join("")
    : `<p class="hint">${esc(DATA.pools_note || "No pool data in this snapshot.")}</p>`;
}

async function init() {
  DATA = await (await fetch("data/data.json")).json();
  coinsById = Object.fromEntries(DATA.coins.map((c) => [c.id, c]));
  const when = new Date(DATA.generated_at);
  $("#updated").textContent = `Data snapshot: ${when.toLocaleString()} (${DATA.generated_at_label})`;
  $("#coverage").innerHTML = `<strong>Coverage:</strong> ${DATA.universe.screened} coins screened from ${DATA.universe.category_coins} in CoinGecko's solana-ecosystem category; ${DATA.universe.pool_liquidity_matched} matched to a Solana DEX pool for liquidity. Source: ${esc(DATA.source)}.`;
  const w = DATA.score_weights;
  $("#weights").innerHTML = [
    ["7-day price change", w.change_7d], ["24h price change", w.change_24h],
    ["Volume / market cap", w.volume_to_mcap], ["Pool liquidity (on-chain)", w.pool_liquidity],
    ["24h volume", w.volume_24h],
  ].map(([l, v]) => `<div class="weight"><strong>${Math.round(v * 100)}%</strong><span>${l} — percentile rank</span></div>`).join("");
  renderKpis(); renderTop5(); renderTable(); renderPortfolio();
  renderPools("#trending-pools", DATA.trending_pools);
  renderPools("#top-pools", DATA.top_pools);
  if (DATA.coins[0]) selectCoin(DATA.coins[0].id, false);
}
$("#search").oninput = renderTable;
$("#only-pool").onchange = renderTable;
$("#show-all").onclick = () => { showAll = true; renderTable(); };
document.querySelectorAll("#cap-chips .chip").forEach((b) => b.onclick = () => {
  document.querySelectorAll("#cap-chips .chip").forEach((x) => x.classList.remove("active"));
  b.classList.add("active"); capFilter = Number(b.dataset.cap); renderTable();
});
document.querySelectorAll("th.sortable").forEach((th) => th.onclick = () => {
  if (sortKey === th.dataset.key) sortDir *= -1; else { sortKey = th.dataset.key; sortDir = th.dataset.key === "name" ? 1 : -1; }
  renderTable();
});
document.querySelectorAll(".quick button").forEach((b) => b.onclick = () => {
  if (b.dataset.amt === "max") {
    const c = coinsById[selectedId], held = c ? (pf.holdings[c.id]?.qty || 0) * c.price : 0;
    $("#trade-amount").value = Math.floor(Math.max(pf.cash, held) * 100) / 100;
  } else $("#trade-amount").value = b.dataset.amt;
});
$("#buy-btn").onclick = () => trade("BUY");
$("#sell-btn").onclick = () => trade("SELL");
$("#reset-btn").onclick = () => {
  if (!confirm("Reset paper portfolio to $10,000? Holdings and history will be cleared.")) return;
  pf = { cash: START_CASH, holdings: {}, history: [] }; savePf(); renderPortfolio();
  $("#trade-msg").textContent = "Portfolio reset to $10,000.";
};
init().catch((e) => { $("#updated").textContent = "Failed to load data/data.json — run npm run fetch."; console.error(e); });
