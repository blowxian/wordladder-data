import type { WordGraph } from './graph';
import { COMMON_MAX_TIER } from './lexicon';
import { familyMask, safeMask } from './family';
import { bestPathInDag, bfs, components, distance, shortestPathDag, tierWeight, toWords } from './search';

export type Band = 'easy' | 'medium' | 'hard';

export interface PuzzleMetrics {
  /** fewest moves (word changes) from start to target over the full list */
  par: number;
  /** number of distinct shortest ladders */
  shortestPaths: number;
  /** neighbours of the start word */
  startDegree: number;
  /** first moves that lie on some shortest ladder */
  goodFirstMoves: number;
  /** share of first moves that do NOT lie on a shortest ladder (0..1) */
  trapRate: number;
  /** fewest moves using only common words (tier <= 35) for intermediate words; -1 if impossible */
  commonPar: number;
  /** least obscure shortest ladder (words incl. endpoints) */
  bestPath: string[];
  /** mean tierWeight (0 common .. 1 obscure) of bestPath's intermediate words */
  obscurity: number;
  /** highest tier among bestPath's intermediate words */
  maxTier: number;
  /** composite difficulty score (higher = harder) */
  score: number;
  band: Band;
}

/** Composite difficulty: longer, fewer routes, more traps, rarer words = harder. */
export function difficultyScore(m: Pick<PuzzleMetrics, 'par' | 'shortestPaths' | 'trapRate' | 'obscurity'>): number {
  return m.par + 1.5 * m.trapRate + 4 * m.obscurity - 0.25 * Math.log2(Math.max(1, m.shortestPaths));
}

/**
 * Band thresholds on difficultyScore per word length: [easy < t0 <= medium < t1 <= hard].
 * Calibrated at the ~30th/70th percentiles of 1500 default-filter puzzles per length
 * (see docs/ENGINE.md); lengths not listed use 5.
 */
export const BAND_THRESHOLDS: Record<number, [number, number]> = {
  3: [4.15, 4.8],
  4: [5.3, 6.1],
  5: [5.8, 7.2],
  6: [5.75, 7.15],
  7: [5.75, 7.15],
};

/** Per-language overrides of BAND_THRESHOLDS (same calibration on that language's lists). */
export const BAND_THRESHOLDS_BY_LANG: Record<string, Record<number, [number, number]>> = {
  ru: { 3: [4.2, 4.75], 4: [5.2, 6.15], 5: [5.2, 6.65] },
};

export function bandFor(length: number, score: number, lang = 'en'): Band {
  const [t0, t1] = BAND_THRESHOLDS_BY_LANG[lang]?.[length] ?? BAND_THRESHOLDS[length] ?? BAND_THRESHOLDS[5]!;
  return score < t0 ? 'easy' : score < t1 ? 'medium' : 'hard';
}

/** Metrics for a start/target pair (ids). null if there is no ladder. */
export function puzzleMetrics(g: WordGraph, a: number, b: number): PuzzleMetrics | null {
  const dag = shortestPathDag(g, a, b);
  if (dag.distance < 0) return null;
  const par = dag.distance;
  const startDegree = g.degree(a);
  const goodFirstMoves = par >= 1 ? dag.layers[1]!.length : 0;
  const trapRate = startDegree ? 1 - goodFirstMoves / startDegree : 0;
  const best = bestPathInDag(g, dag, a, b)!;
  const mids = best.slice(1, -1);
  const obscurity = mids.length ? mids.reduce((s, v) => s + tierWeight(g.tier(v)), 0) / mids.length : 0;
  const maxTier = mids.reduce((m, v) => Math.max(m, g.tier(v)), 0);
  const commonPar = distance(g, a, b, { mask: g.tierMask(COMMON_MAX_TIER) });
  const base = { par, shortestPaths: dag.count, trapRate, obscurity };
  const score = difficultyScore(base);
  return {
    ...base,
    startDegree,
    goodFirstMoves,
    commonPar,
    bestPath: toWords(g, best),
    maxTier,
    score,
    band: bandFor(g.length, score, g.lex.lang),
  };
}

export function puzzleMetricsForWords(g: WordGraph, start: string, target: string): PuzzleMetrics | null {
  const a = g.id(start);
  const b = g.id(target);
  return a < 0 || b < 0 ? null : puzzleMetrics(g, a, b);
}

// ---------------------------------------------------------------- randomness

export type Rng = () => number;

/** Deterministic PRNG (mulberry32), returns floats in [0,1). */
export function mulberry32(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a hash of a string (for string seeds). */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rngFrom(seed: number | string): Rng {
  return mulberry32(typeof seed === 'string' ? hashString(seed) : seed);
}

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

export function shuffle<T>(rng: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

// ---------------------------------------------------------------- generator

export interface PuzzleFilters {
  parMin: number;
  parMax: number;
  /** endpoints must have tier <= this (default 20 = very common) */
  endpointMaxTier?: number;
  /** a par ladder must exist using intermediate words with tier <= this (default 35); null = no requirement */
  pathMaxTier?: number | null;
  /** English only: reject endpoints that look inflected: -s (not -ss) for 4+ letters, -ed for 5+, -ing for 6+ (default true) */
  plainEndpoints?: boolean;
  maxObscurity?: number;
  minShortestPaths?: number;
  maxShortestPaths?: number;
  bands?: Band[];
  /** return true to reject a pair (e.g. already used) */
  exclude?: (start: string, target: string) => boolean;
  /** reject a single endpoint word */
  excludeWord?: (word: string) => boolean;
  /**
   * Classroom/family-safe policy (default true): endpoints are never on the family exclusion list and a
   * par ladder must exist through family-safe words (src/engine/family.ts).
   */
  family?: boolean;
}

/** Default par windows per length (moves). */
export const DEFAULT_PAR: Record<number, [number, number]> = {
  3: [3, 5],
  4: [4, 7],
  5: [4, 8],
  6: [4, 8],
  7: [4, 9],
};

export function defaultFilters(length: number): PuzzleFilters {
  const [parMin, parMax] = DEFAULT_PAR[length] ?? [4, 8];
  return { parMin, parMax, endpointMaxTier: 20, pathMaxTier: 35, plainEndpoints: true };
}

export interface Puzzle {
  start: string;
  target: string;
  length: number;
  par: number;
  metrics: PuzzleMetrics;
}

/** Heuristic "not an inflected form" check for endpoints. Only English rules so far; other languages pass. */
export function isPlainWord(w: string, lang = 'en'): boolean {
  if (lang !== 'en') return true;
  if (w.length >= 4 && /[^s]s$/.test(w)) return false;
  if (w.length >= 5 && /[^e]ed$/.test(w)) return false;
  if (w.length >= 6 && /ing$/.test(w)) return false;
  return true;
}

const poolCache = new WeakMap<WordGraph, Map<string, number[]>>();

/** Candidate endpoint ids: tier-eligible, plain, inside the largest component of the path subgraph. */
function pathMaskFor(g: WordGraph, maxTier: number | null, family: boolean): Uint8Array | null {
  if (maxTier === null) return family ? familyMask(g) : null;
  return family ? safeMask(g, maxTier) : g.tierMask(maxTier);
}

function endpointPool(g: WordGraph, endpointMaxTier: number, pathMaxTier: number | null, plain: boolean, family: boolean): number[] {
  const key = `${endpointMaxTier}|${pathMaxTier}|${plain}|${family}`;
  let m = poolCache.get(g);
  if (!m) poolCache.set(g, (m = new Map()));
  let pool = m.get(key);
  if (!pool) {
    const mask = pathMaskFor(g, pathMaxTier === null ? null : Math.max(pathMaxTier, endpointMaxTier), family);
    const fam = family ? familyMask(g) : null;
    const cc = components(g, mask);
    pool = [];
    for (let i = 0; i < g.n; i++)
      if (g.tier(i) <= endpointMaxTier && cc.comp[i] === cc.largest && (!fam || fam[i]) && (!plain || isPlainWord(g.word(i), g.lex.lang))) pool.push(i);
    m.set(key, pool);
  }
  return pool;
}

/**
 * Random puzzle satisfying the filters, or null after maxTries attempts.
 * Picks a start, then a target par distance uniformly in [parMin, parMax], then a target
 * at that distance; finally checks metrics-based filters.
 */
export function generatePuzzle(g: WordGraph, rng: Rng, filters: PuzzleFilters, maxTries = 400): Puzzle | null {
  const endpointMaxTier = filters.endpointMaxTier ?? 20;
  const pathMaxTier = filters.pathMaxTier === undefined ? 35 : filters.pathMaxTier;
  const family = filters.family ?? true;
  const pool = endpointPool(g, endpointMaxTier, pathMaxTier, filters.plainEndpoints ?? true, family);
  if (!pool.length) return null;
  const inPool = new Uint8Array(g.n);
  for (const i of pool) inPool[i] = 1;
  const pathMask = pathMaskFor(g, pathMaxTier === null ? null : Math.max(pathMaxTier, endpointMaxTier), family);
  for (let t = 0; t < maxTries; t++) {
    const a = pick(rng, pool);
    if (filters.excludeWord?.(g.display(a))) continue;
    const want = filters.parMin + Math.floor(rng() * (filters.parMax - filters.parMin + 1));
    // distances through the path subgraph; the full-graph par must match (common ladder is optimal)
    const d = bfs(g, a, { mask: pathMask, maxDepth: want });
    const cands: number[] = [];
    for (let i = 0; i < g.n; i++) if (d[i] === want && inPool[i]) cands.push(i);
    if (!cands.length) continue;
    const b = pick(rng, cands);
    const sw = g.display(a);
    const tw = g.display(b);
    if (filters.excludeWord?.(tw) || filters.exclude?.(sw, tw)) continue;
    const m = puzzleMetrics(g, a, b);
    if (!m) continue;
    if (m.par < filters.parMin || m.par > filters.parMax) continue;
    if (pathMaxTier !== null && m.par !== want) continue; // a shortcut through rarer words exists
    if (filters.maxObscurity !== undefined && m.obscurity > filters.maxObscurity) continue;
    if (filters.minShortestPaths !== undefined && m.shortestPaths < filters.minShortestPaths) continue;
    if (filters.maxShortestPaths !== undefined && m.shortestPaths > filters.maxShortestPaths) continue;
    if (filters.bands && !filters.bands.includes(m.band)) continue;
    return { start: sw, target: tw, length: g.length, par: m.par, metrics: m };
  }
  return null;
}

/** Seeded puzzle for "unlimited" mode: same seed -> same puzzle. */
export function unlimitedPuzzle(g: WordGraph, seed: number | string, band?: Band): Puzzle | null {
  const f = defaultFilters(g.length);
  return generatePuzzle(g, rngFrom(seed), band ? { ...f, bands: [band] } : f, 2000);
}
