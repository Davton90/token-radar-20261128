// The token radar's model: one frozen snapshot in, one ranked board out.
//
// A protocol is pre-token when the snapshot records no market cap, no CoinGecko id and no
// symbol. The board covers every watchlist slug (the floor, never the ceiling) and adds the
// strongest pre-token protocols below the floor: the early rows the radar exists to find.
//
// Implied value is the entry's own claim, derived only from the snapshot's figures:
//
//   base      = tvl_usd x BASE_MULTIPLE
//   growth    = clamp(change_7d, -50, 150) per cent
//   growthMul = 1 + growth/100 x GROWTH_WEIGHT
//   maturity  = 0.55 + min(age_days, 1095)/1095 x 0.45
//   category  = CATEGORY_FACTORS[category] (1.0 when unknown)
//   chains    = 1 + min(unique chains, 8) x CHAIN_WEIGHT
//   implied   = base x growthMul x maturity x category x chains
//
// No protocol name is special-cased: the same function scores every row.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_weight: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.18,
  growth_weight: 0.28,
  growth_floor: -50,
  growth_cap: 150,
  maturity_floor: 0.62,
  maturity_range: 0.30,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_weight: 0.02,
};

export const MODEL_VERSION = 'radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries. */
export const EARLY_ROWS = 200;

/** How many live-token protocols the Live token view carries. */
export const LIVE_ROWS = 24;

/** Category multipliers: how much a protocol's own record is worth per dollar of TVL. */
const CATEGORY_FACTORS: Record<string, number> = {
  dex: 1.1,
  dexs: 1.1,
  lending: 1.15,
  cdp: 1.15,
  'yield': 1.2,
  'yield aggregator': 1.2,
  'leveraged farming': 1.25,
  perps: 1.3,
  perpetual: 1.3,
  derivatives: 1.25,
  'risk curators': 1.05,
  'treasury management': 1.1,
  rwa: 1.25,
  'real world assets': 1.25,
  stablecoin: 1.05,
  'stable payment': 1.05,
  prediction: 1.15,
  'prediction market': 1.15,
  insurance: 1.0,
  'restaking': 1.1,
  'liquid restaking': 1.1,
  'liquid staking': 1.05,
  'canonical bridge': 0.9,
  bridge: 0.9,
  cex: 0.8,
};

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  confidence: number;
  signals: string[];
  reason: string;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    category_multiplier: number;
    chain_multiplier: number;
    size_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
  farm_cost_usd: number;
  farm_days: number;
  risk: string;
  strategy: string;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  confidence: number;
  signals: string[];
  reason: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  category_multiplier: number;
  chain_multiplier: number;
  size_multiplier: number;
  farm_cost_usd: number;
  farm_days: number;
  risk: string;
  strategy: string;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function categoryFactor(category: string | null): number {
  if (category === null) return 1.0;
  const key = category.toLowerCase();
  if (CATEGORY_FACTORS[key] !== undefined) return CATEGORY_FACTORS[key]!;
  for (const [k, v] of Object.entries(CATEGORY_FACTORS)) {
    if (key.includes(k)) return v;
  }
  return 1.0;
}

export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  categoryMult: number;
  chainMult: number;
  sizeMult: number;
  age: number | null;
  confidence: number;
  reason: string;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  // A dampened growth factor: a hot week helps, but never dominates the protocol's own record.
  const growthMult = 1 + Math.tanh(growthPct / 60) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const categoryMult = categoryFactor(protocol.category);
  const chainMult = 0.92 + Math.min(protocol.chains.length, 6) * model.chain_weight;
  const sizeMult = protocol.tvl_usd >= 1_000_000_000 ? 1.0 : protocol.tvl_usd >= 100_000_000 ? 0.95 : 0.88;
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * categoryMult * chainMult * sizeMult));
  let confidence = 0.35;
  if (age !== null) confidence += 0.2;
  if (protocol.change_7d !== null) confidence += 0.15;
  if (protocol.category !== null) confidence += 0.15;
  if (protocol.chains.length > 1) confidence += 0.15;
  const reason = `${formatMoney(protocol.tvl_usd)} TVL × ${model.base_multiple} base × ${growthMult.toFixed(2)} growth (${pctText(growthPct)}) × ${maturityMult.toFixed(2)} maturity (${age === null ? 'age unknown' : age + ' days'}) × ${categoryMult.toFixed(2)} ${protocol.category ?? 'category'} × ${chainMult.toFixed(2)} chains × ${sizeMult.toFixed(2)} size = ${formatMoney(implied)}`;
  return { implied, growthPct, growthMult, maturityMult, categoryMult, chainMult, sizeMult, age, confidence: Math.min(1, confidence), reason };
}

function pctText(n: number): string {
  return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export interface BoardSummary {
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  return scored.map((s, i) => {
    const p = s.p;
    const age = s.age;
    const farm = farmPlan(p, age);
    const signals = [
      `$${formatMoney(p.tvl_usd)} TVL`,
      p.change_7d === null ? '7d change not reported' : `7d ${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}%`,
      age === null ? 'age not reported' : `${age} days without a token`,
      `${p.chains.length} chain${p.chains.length === 1 ? '' : 's'}`,
    ];
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: age,
      implied_value_usd: s.implied,
      confidence: round4(s.confidence),
      signals,
      reason: s.reason,
      model: {
        base_multiple: model.base_multiple,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        category_multiplier: round4(s.categoryMult),
        chain_multiplier: round4(s.chainMult),
        size_multiplier: round4(s.sizeMult),
        age_days: age,
      },
      farm_steps: farm.steps.map(stepText),
      farm_cost_usd: farm.cost,
      farm_days: farm.days,
      risk: farm.risk,
      strategy: farm.strategy,
    };
  });
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function formatMoney(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return String(n);
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

export function farmPlan(p: SnapshotProtocol, age: number | null): { steps: FarmStep[]; cost: number; days: number; risk: string; strategy: string } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const name = p.name;
  const c = (p.category ?? '').toLowerCase();

  let strategy = 'Deposit + provide';
  let primary = `Deposit $${capital} USDC into ${name} on ${chain}.`;
  let secondary = 'Provide the deposited funds as liquidity in its main pool.';
  let weekly = 'Make one qualifying action each week and log it.';

  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    strategy = 'Lending loop';
    primary = `Supply $${capital} USDC to ${name} on ${chain}.`;
    secondary = `Borrow $${Math.round(capital * 0.6)} against it and supply the borrowed USDC again (2x loop).`;
    weekly = 'Rebalance the loop weekly and claim the lending rewards.';
  } else if (c.includes('dex') || c.includes('yield') || c.includes('leveraged')) {
    strategy = 'LP + compound';
    primary = `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}.`;
    secondary = 'Stake the LP receipt in the protocol gauge if it has one.';
    weekly = 'Compound the fees weekly and rebalance if the pool drifts more than 10%.';
  } else if (c.includes('perpetual') || c.includes('derivative')) {
    strategy = 'Perps hedge';
    primary = `Deposit $${capital} USDC as margin on ${name}.`;
    secondary = 'Open one small long and one small short to keep the position delta-neutral.';
    weekly = 'Check funding rates weekly and top up margin if it falls below 20%.';
  } else if (c.includes('bridge')) {
    strategy = 'Bridge + use';
    primary = `Bridge $${capital} USDC to ${chain} through ${name}.`;
    secondary = 'Use the bridged funds in the protocol app once, then keep them there.';
    weekly = 'Move a small amount back and forth weekly to keep the activity counted.';
  } else if (c.includes('staking') || c.includes('restak')) {
    strategy = 'Stake + restake';
    primary = `Stake $${capital} of the chain's staking asset through ${name}.`;
    secondary = 'Keep the receipt and restake the rewards if the protocol allows.';
    weekly = 'Claim and restake the rewards weekly.';
  } else if (c.includes('rwa')) {
    strategy = 'RWA mint + hold';
    primary = `Mint $${capital} of the protocol's yield asset on ${chain}.`;
    secondary = 'Hold the asset and collect the yield in the protocol app.';
    weekly = 'Check the yield and the issuer report weekly.';
  } else if (c.includes('prediction')) {
    strategy = 'Market position';
    primary = `Fund $${capital} and place one position on ${name}.`;
    secondary = 'Keep it open and add a second market after a week.';
    weekly = 'Review the market odds weekly and adjust the position.';
  } else if (c.includes('curator') || c.includes('allocator') || c.includes('treasury')) {
    strategy = 'Vault deposit';
    primary = `Deposit $${capital} into a ${name} vault on ${chain}.`;
    secondary = 'Keep the shares and let the curator allocate the capital.';
    weekly = 'Check the vault allocation and fee tier weekly.';
  } else if (c.includes('insurance')) {
    strategy = 'Cover purchase';
    primary = `Buy $${capital} of cover from ${name} on ${chain}.`;
    secondary = 'Keep the policy active and note the renewal date.';
    weekly = 'Check the cover terms and claims process weekly.';
  } else if (c.includes('stable')) {
    strategy = 'Stable mint + LP';
    primary = `Mint or deposit $${capital} of the stable asset through ${name}.`;
    secondary = 'Provide it as liquidity in the main pool if one exists.';
    weekly = 'Check the peg and the pool depth weekly.';
  }

  const risk = p.tvl_usd >= 1_000_000_000
    ? 'Low: deep liquidity and a long record. The main risk is a token launch that never comes.'
    : p.tvl_usd >= 100_000_000
      ? 'Medium: the protocol is established but the token is still a promise. Size the position you can lose.'
      : 'High: thin liquidity and a short record. Use a small position and treat the gas as the real cost.';

  return {
    cost: capital,
    days: hold,
    risk,
    strategy,
    steps: [
      { text: 'Use a fresh wallet funded only with what you plan to farm.', cost: 'under $3 of gas', time: '5 minutes' },
      { text: primary, cost: `$${capital} capital + $${capital >= 150 ? 8 : 4} gas`, time: '15 minutes' },
      { text: secondary, cost: 'about $3 of gas', time: '20 minutes' },
      { text: weekly, cost: '$2 of gas a week', time: '10 minutes a week' },
      { text: `Hold for at least ${hold} days so two snapshots count the activity.`, cost: `$${capital} stays in the position`, time: `${hold} days` },
      { text: 'Claim only from the protocol\'s own rewards page, never a paid link.', cost: 'no fee to check', time: '10 minutes' },
      { text: `Set an exit rule: unwind if no token has launched by day ${hold}.`, cost: 'the gas to exit', time: '5 minutes' },
    ],
  };
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    confidence: row.confidence,
    signals: row.signals,
    reason: row.reason,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    category_multiplier: row.model.category_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    size_multiplier: row.model.size_multiplier,
    farm_cost_usd: row.farm_cost_usd,
    farm_days: row.farm_days,
    risk: row.risk,
    strategy: row.strategy,
    farm_steps: row.farm_steps,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}