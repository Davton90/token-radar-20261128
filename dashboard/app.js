// Radar board, detail panel and filters.
// Token Launch Radar dashboard: a sortable board, a detail panel and a method note.
// The data is window.RADAR, written by main.ts from the same board it ranks.

const RADAR = window.RADAR;
const $ = (id) => document.getElementById(id);

const state = {
  tab: 'board',
  sort: 'rank',
  dir: 1,
  search: '',
  category: '',
  chain: '',
  selected: null,
};

const watch = new Set(RADAR.watchlist || []);

function money(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
  return '$' + n;
}

function pct(n) {
  if (n === null || n === undefined) return '—';
  return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
}

function age(n) {
  return n === null || n === undefined ? '—' : n + ' d';
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function allRows() {
  if (state.tab === 'live') {
    return RADAR.live.map((r, i) => ({ ...r, rank: i + 1, implied_value_usd: r.mcap_usd, age_days: null, confidence: 1, farm_steps: [], signals: [] }));
  }
  if (state.tab === 'watchlist') return RADAR.rows.filter((r) => watch.has(r.slug));
  if (state.tab === 'early') return RADAR.rows.filter((r) => !watch.has(r.slug));
  return RADAR.rows;
}

function visibleRows() {
  const q = state.search.trim().toLowerCase();
  let rows = allRows().filter((r) => {
    if (state.category && (r.category || '') !== state.category) return false;
    if (state.chain && !r.chains.includes(state.chain)) return false;
    if (q) {
      const hay = (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const key = state.sort;
  rows = rows.slice().sort((a, b) => {
    let va = a[key];
    let vb = b[key];
    if (key === 'name') return String(va).localeCompare(String(vb)) * state.dir;
    if (va === null || va === undefined) va = -Infinity;
    if (vb === null || vb === undefined) vb = -Infinity;
    return (va - vb) * state.dir;
  });
  return rows;
}

function renderStats() {
  const stats = [
    [RADAR.board_size, 'ranked'],
    [RADAR.watchlist_size, 'watchlist'],
    [RADAR.early_size, 'early'],
    [RADAR.live_size, 'live tokens'],
  ];
  $('stats').innerHTML = stats.map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('');
  $('sub').textContent = `Snapshot ${RADAR.as_of} · model ${RADAR.model_version} · floor ${money(RADAR.floor_usd)}`;
}

function renderMethod() {
  const m = RADAR.model;
  $('method').innerHTML = `
    <h3>How value is derived</h3>
    <div>Every row is scored from the snapshot alone: TVL, seven-day change, days without a token, category and chain count. No name is special-cased.</div>
    <code>base = TVL × ${m.base_multiple}</code>
    <code>growth = 1 + tanh(clamp(7d, ${m.growth_floor}, ${m.growth_cap}) / 60) × ${m.growth_weight}</code>
    <code>maturity = ${m.maturity_floor} + min(age, ${m.maturity_days}) / ${m.maturity_days} × ${m.maturity_range}</code>
    <code>chains = 0.92 + min(chains, 6) × ${m.chain_weight} · size = 1.0 / 0.95 / 0.88</code>
    <code>implied = base × growth × maturity × category × chains × size</code>
    <div style="margin-top:8px">The watchlist is the floor, never the ceiling: the board also carries ${RADAR.early_size} early pre-token protocols below it.</div>`;
}

function fillSelects() {
  const cats = [...new Set(RADAR.rows.map((r) => r.category).filter(Boolean))].sort();
  const chains = [...new Set(RADAR.rows.flatMap((r) => r.chains))].sort();
  $('category').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

function renderTable() {
  const rows = visibleRows();
  $('empty').hidden = rows.length > 0;
  $('rows').innerHTML = rows.map((r) => {
    const conf = Math.round((r.confidence || 0) * 100);
    return `<tr data-slug="${esc(r.slug)}" class="${state.selected === r.slug ? 'sel' : ''}">
      <td><span class="rank">${r.rank}</span></td>
      <td class="name"><b>${esc(r.name)}</b><span>${esc(r.category || 'uncategorised')} · ${esc(r.slug)}</span></td>
      <td class="num">${money(r.tvl_usd)}</td>
      <td class="num ${(r.change_7d || 0) >= 0 ? 'up' : 'down'}">${pct(r.change_7d)}</td>
      <td class="num">${age(r.age_days)}</td>
      <td class="num value">${money(r.implied_value_usd)}</td>
      <td><div class="conf"><div class="confbar"><i style="width:${conf}%"></i></div><span>${conf}%</span></div></td>
    </tr>`;
  }).join('');
  document.querySelectorAll('#rows tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      state.selected = tr.dataset.slug;
      renderTable();
      renderDetail();
      if (window.__shotDetail) {
        const el = tr;
        el.scrollIntoView({ block: 'center' });
      }
    });
  });
  document.querySelectorAll('thead th').forEach((th) => {
    th.classList.toggle('on', th.dataset.sort === state.sort);
  });
}

function bar(label, value, max, text) {
  const w = Math.max(2, Math.min(100, (value / max) * 100));
  return `<div class="brow"><span>${label}</span><div class="btrack"><i style="width:${w}%"></i></div><b>${text}</b></div>`;
}

function renderDetail() {
  const rows = visibleRows();
  let r = rows.find((x) => x.slug === state.selected) || rows[0];
  if (!r) {
    $('detail').innerHTML = '<p class="placeholder">Select a protocol to see its value breakdown and farm plan.</p>';
    return;
  }
  state.selected = r.slug;
  const steps = (r.farm_steps || []).map((s) => `<li>${esc(s)}</li>`).join('');
  const signals = (r.signals || []).map((s) => `<span class="chip">${esc(s)}</span>`).join('');
  const maxBase = Math.max(1, r.implied_value_usd);
  const breakdown = state.tab === 'live'
    ? `<div class="breakdown"><h3>Market record</h3>
        ${bar('Market cap', r.mcap_usd || 0, Math.max(1, r.mcap_usd || 1), money(r.mcap_usd))}
        ${bar('TVL', r.tvl_usd, Math.max(1, r.tvl_usd), money(r.tvl_usd))}
       </div>`
    : `<div class="breakdown"><h3>Value breakdown</h3>
        ${bar('Growth', r.growth_multiplier, 2.2, '×' + r.growth_multiplier.toFixed(2))}
        ${bar('Maturity', r.maturity_multiplier, 1.1, '×' + r.maturity_multiplier.toFixed(2))}
        ${bar('Category', r.category_multiplier, 1.5, '×' + r.category_multiplier.toFixed(2))}
        ${bar('Chains', r.chain_multiplier, 1.1, '×' + r.chain_multiplier.toFixed(2))}
        ${bar('Size', r.size_multiplier || 1, 1.1, '×' + (r.size_multiplier || 1).toFixed(2))}
       </div>`;

  $('detail').innerHTML = `
    <div class="kicker">${state.tab === 'live' ? 'Live token · already trades' : 'Pre-token · rank ' + r.rank}</div>
    <h2>${esc(r.name)}</h2>
    <div class="sub">${esc(r.category || 'uncategorised')} · ${r.chains.map(esc).join(', ') || 'chain not reported'}</div>
    <div class="bigvalue"><span>${state.tab === 'live' ? 'Market cap' : 'Implied value'}</span><b>${money(state.tab === 'live' ? r.mcap_usd : r.implied_value_usd)}</b><small>${state.tab === 'live' ? 'the market’s own number, not the model’s' : 'the model’s claim, not a prediction of a launch'}</small></div>
    ${state.tab === 'live' ? '' : `<div class="reason">${esc(r.reason || '')}</div>`}
    <div class="signals"><span class="chip strong">${esc(r.strategy || "Deposit + provide")}</span>${signals}</div>
    ${breakdown}
    ${state.tab === 'live' ? '' : `<div class="farm"><h3>Farm plan · ${money(r.farm_cost_usd)} · ${r.farm_days} days</h3><ol>${steps}</ol></div>`}
    ${state.tab === 'live' ? '' : `<div class="risk"><h3>Risk</h3>${esc(r.risk || '')}</div>`}
  `;
}

function setTab(tab) {
  state.tab = tab;
  state.selected = null;
  state.sort = tab === 'live' ? 'mcap_usd' : 'rank';
  state.dir = tab === 'live' ? -1 : 1;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  renderTable();
  renderDetail();
}

function init() {
  renderStats();
  renderMethod();
  fillSelects();
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('thead th').forEach((th) => th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (state.sort === key) state.dir *= -1;
    else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
    renderTable();
    renderDetail();
  }));
  $('search').addEventListener('input', (e) => { state.search = e.target.value; state.selected = null; renderTable(); renderDetail(); });
  $('category').addEventListener('change', (e) => { state.category = e.target.value; state.selected = null; renderTable(); renderDetail(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; state.selected = null; renderTable(); renderDetail(); });

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot === 'detail') {
    state.selected = RADAR.rows[Math.min(6, RADAR.rows.length - 1)].slug;
    window.__shotDetail = true;
  }
  if (shot === 'filter') {
    const chain = [...$('chain').options].map((o) => o.value).find((c) => c === 'Solana') || '';
    state.category = '';
    state.chain = chain;
    $('category').value = '';
    $('chain').value = chain;
    state.selected = null;
  }
  if (shot === 'board') {
    state.selected = RADAR.rows[0].slug;
  }

  renderTable();
  renderDetail();
  if (shot === 'detail') {
    const tr = document.querySelector(`#rows tr[data-slug="${state.selected}"]`);
    if (tr) tr.scrollIntoView({ block: 'center' });
  }
  window.__shotReady = true;
}

init();