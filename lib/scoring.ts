// scoring.ts — the radar's value model.
//
// Everything here is a pure function of the sealed snapshot. The model answers
// one question per protocol: if this protocol issued a token today and its
// record stayed as it is, what would that token be worth? Three ingredients,
// all from the snapshot's own figures:
//
//   size      the protocol's TVL times the going multiple for its category.
//             The multiple is not a guess: it is the median market-cap-to-TVL
//             ratio of the token-bearing protocols in the same category, read
//             off this same snapshot. A category with no token-bearing
//             comparable falls back to the global median.
//   momentum  its seven-day TVL change, clamped, so a hot protocol is worth
//             more than a cold one of the same size, and a shrinking one less.
//   staying   how long it has run with no token, and how many chains it runs
//             on. A protocol that held users for years without a token, across
//             several chains, has more launch value banked than a new one.
//
// The board ranks by that implied value, never by TVL alone and never from a
// hard-coded list of names, so a small fast grower can outrank a large slow
// one. Only protocols that record no token are ranked, and only those that
// pass the watchlist's own launchable test: a wrapped, staked or bridged
// product of a token that already trades is not a launch, so it never ranks.
// The 416 that record a token are the comparables the multiples come from,
// and the dashboard says so.

import '../dashboard/steps.js';

export interface Protocol {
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
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  tvl_usd: number;
  category: string | null;
  chains: string[];
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  momentum: number;
  freshness: number;
  reach: number;
}

export interface BoardStats {
  as_of: string;
  floor_usd: number;
  total_protocols: number;
  pre_token: number;
  token_bearing: number;
  watchlist_count: number;
  board_rows: number;
  excluded: number;
  global_multiple: number;
  multiples: Record<string, number>;
}

type StepsApi = { buildSteps: (row: {
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
}) => string[] };

function stepsApi(): StepsApi {
  const api = (globalThis as unknown as { RadarSteps?: StepsApi }).RadarSteps;
  if (!api) throw new Error('scoring: dashboard/steps.js did not register RadarSteps');
  return api;
}

/** Parse and check the sealed snapshot's shape. */
export function parseSnapshot(text: string): Snapshot {
  const data = JSON.parse(text) as Partial<Snapshot>;
  if (typeof data.as_of !== 'string' || typeof data.source !== 'string') {
    throw new Error('scoring: snapshot has no as_of/source');
  }
  if (!Array.isArray(data.protocols) || !Array.isArray(data.watchlist)) {
    throw new Error('scoring: snapshot has no protocols/watchlist arrays');
  }
  if (typeof data.floor_usd !== 'number') throw new Error('scoring: snapshot has no floor_usd');
  for (const p of data.protocols as Protocol[]) {
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new Error('scoring: snapshot protocol is missing slug/name/tvl_usd');
    }
  }
  return data as Snapshot;
}

/** Whole days from a YYYY-MM-DD date to the snapshot's as_of day. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(from + 'T00:00:00Z');
  const b = Date.parse(to + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The going multiple per category: the median market-cap-to-TVL ratio of the
 * token-bearing protocols in that category. Categories with no comparable use
 * the global median; with no comparable at all the model falls back to 0.35.
 */
export function categoryMultiples(protocols: Protocol[]): { byCategory: Map<string, number>; global: number } {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const key = p.category ?? 'Uncategorised';
    const list = byCategory.get(key) ?? [];
    list.push(ratio);
    byCategory.set(key, list);
  }
  const global = median(all) || 0.35;
  const out = new Map<string, number>();
  // A category's own median only counts when at least three token-bearing
  // protocols back it: with one or two, a single outlier IS the median (one
  // prediction market's ratio here is 400x). Thin categories use the global.
  for (const [key, list] of byCategory) {
    out.set(key, list.length >= 3 ? median(list) || global : global);
  }
  return { byCategory: out, global };
}

function multipleFor(p: Protocol, multiples: { byCategory: Map<string, number>; global: number }): number {
  return multiples.byCategory.get(p.category ?? 'Uncategorised') ?? multiples.global;
}

/** The implied value of one pre-token protocol, in whole dollars. */
export function impliedValue(
  p: Protocol,
  multiple: number,
  asOf: string,
): { value: number; momentum: number; freshness: number; reach: number; ageDays: number | null } {
  const change = p.change_7d ?? 0;
  const momentum = 1 + (0.6 * clamp(change, -40, 150)) / 100;
  const ageDays = p.listed_at === null ? null : daysBetween(p.listed_at, asOf);
  const age = ageDays ?? 365;
  const freshness = 1 + 0.25 * (1 - Math.min(age, 900) / 900);
  const reach = 1 + 0.05 * Math.min(p.chains.length, 6);
  const value = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * freshness * reach));
  return { value, momentum, freshness, reach, ageDays };
}

// The watchlist's own test, applied to every board row: a wrapped, staked or
// bridged product of a token that already trades is not a token that does not
// exist yet (WBTC is Bitcoin on Ethereum), so it never ranks as a launch.
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol can plausibly be a launch, by the watchlist's own rule. */
export function launchable(p: Protocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

const BOARD_ROWS = 200;

/**
 * Build the board: every watchlist protocol, plus the highest-valued pre-token
 * protocols outside it that pass the launchable test, ranked by implied value.
 * The watchlist is the floor, never the ceiling: at least 60 of the rows name
 * protocols outside it. Wrapped, staked and bridged products are left out of
 * both halves, so the board holds 198 rows here, not 200.
 */
export function buildBoard(snapshot: Snapshot): { rows: BoardRow[]; stats: BoardStats } {
  const watchlist = new Set(snapshot.watchlist);
  const preToken = snapshot.protocols.filter((p) => p.gecko_id === null && p.symbol === null);
  const ranked = preToken.filter(launchable);
  const tokenBearing = snapshot.protocols.length - preToken.length;
  const multiples = categoryMultiples(snapshot.protocols);
  const api = stepsApi();

  const scored = ranked.map((p) => {
    const multiple = multipleFor(p, multiples);
    const { value, momentum, freshness, reach, ageDays } = impliedValue(p, multiple, snapshot.as_of);
    return { p, value, multiple, momentum, freshness, reach, ageDays };
  });
  scored.sort((a, b) => (b.value - a.value) || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const inWatchlist = scored.filter((s) => watchlist.has(s.p.slug));
  const outside = scored.filter((s) => !watchlist.has(s.p.slug));
  const picked = [...inWatchlist, ...outside.slice(0, BOARD_ROWS - inWatchlist.length)];
  picked.sort((a, b) => (b.value - a.value) || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const rows: BoardRow[] = picked.map((s, index) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: index + 1,
    implied_value_usd: s.value,
    farm_steps: api.buildSteps({
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
    }),
    tvl_usd: s.p.tvl_usd,
    category: s.p.category,
    chains: s.p.chains,
    change_7d: s.p.change_7d,
    age_days: s.ageDays,
    watchlist: watchlist.has(s.p.slug),
    multiple: Math.round(s.multiple * 10000) / 10000,
    momentum: Math.round(s.momentum * 10000) / 10000,
    freshness: Math.round(s.freshness * 10000) / 10000,
    reach: Math.round(s.reach * 10000) / 10000,
  }));

  const multiplesRecord: Record<string, number> = {};
  for (const [key, value] of multiples.byCategory) multiplesRecord[key] = Math.round(value * 10000) / 10000;

  return {
    rows,
    stats: {
      as_of: snapshot.as_of,
      floor_usd: snapshot.floor_usd,
      total_protocols: snapshot.protocols.length,
      pre_token: preToken.length,
      token_bearing: tokenBearing,
      watchlist_count: snapshot.watchlist.length,
      board_rows: rows.length,
      excluded: preToken.length - ranked.length,
      global_multiple: Math.round(multiples.global * 10000) / 10000,
      multiples: multiplesRecord,
    },
  };
}

/** The gate's own checks on a finished board; returns the first problem, if any. */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, not 100 to 4000`;
  const watchlist = new Set(snapshot.watchlist);
  const seen = new Set<string>();
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (!slugs.has(row.slug)) return `row ${i + 1} names ${row.slug}, not a snapshot protocol`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.name.trim().length === 0) return `row ${i + 1} has an empty name`;
    if (row.rank !== i + 1) return `row ${i + 1} has rank ${row.rank}, not ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `row ${i + 1} has implied value ${row.implied_value_usd}`;
    }
    if (row.implied_value_usd > 100000000000000) return `row ${i + 1} implies over $100T`;
    if (i > 0 && row.implied_value_usd > rows[i - 1]!.implied_value_usd) {
      return `implied value rises from rank ${i} to rank ${i + 1}`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${i + 1} has ${row.farm_steps.length} farm steps, not 3 to 12`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${i + 1} has a farm step of ${len} characters`;
    }
  }
  for (const slug of watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  if (rows.every((r) => r.implied_value_usd === rows[0]!.implied_value_usd)) {
    return 'every implied value is the same: not a ranking';
  }
  return null;
}
