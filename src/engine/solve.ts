import { hamming, type WordGraph } from './graph';
import { chars, toKey, wordLength } from './language';
import { isWordShape, normalizeWord, SUPPORTED_LENGTHS, type Lexicon } from './lexicon';
import {
  allShortestPaths,
  bestPathInDag,
  bfs,
  commonPath,
  components,
  shortestPath,
  tierWeight,
  toWords,
  type CommonPathMode,
} from './search';

/** Plain Levenshtein distance over code points. */
export function levenshtein(as: string, bs: string): number {
  if (as === bs) return 0;
  const a = chars(as);
  const b = chars(bs);
  const m = a.length;
  const n = b.length;
  let prev = new Array<number>(n + 1);
  let cur = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + c);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n]!;
}

/**
 * Closest valid words of the same length as `word` (which is not in the list):
 * ranked by edit distance, then Hamming distance, then commonness, then alphabet.
 */
export function suggestWords(lex: Lexicon, word: string, limit = 5): string[] {
  const w = toKey(word, lex.lang);
  if (wordLength(w) !== lex.length) return [];
  const scored: [number, number, number, number][] = [];
  lex.words.forEach((c, i) => {
    if (c === w) return;
    const d = levenshtein(w, c);
    if (d <= 2) scored.push([d, hamming(w, c), lex.tiers[i]!, i]);
  });
  scored.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
  return scored.slice(0, limit).map((s) => lex.display(s[3]));
}

export type PreflightResult =
  | { ok: true; from: string; to: string; length: number }
  | { ok: false; reason: 'empty'; which: ('from' | 'to')[] }
  | { ok: false; reason: 'invalid-chars'; which: ('from' | 'to')[] }
  | { ok: false; reason: 'length-mismatch'; fromLength: number; toLength: number }
  | { ok: false; reason: 'unsupported-length'; length: number; supported: readonly number[] };

export interface PreflightOptions {
  lang?: string;
  supported?: readonly number[];
}

/**
 * Checks that need no lexicon. Call first; on ok, load the lexicon for (`lang`, `length`)
 * and call solve(). `from`/`to` in the result are matching keys.
 */
export function preflight(fromRaw: string, toRaw: string, opts: PreflightOptions = {}): PreflightResult {
  const lang = opts.lang ?? 'en';
  const supported = opts.supported ?? SUPPORTED_LENGTHS;
  const from = normalizeWord(fromRaw, lang);
  const to = normalizeWord(toRaw, lang);
  const empty = (['from', 'to'] as const).filter((k) => !(k === 'from' ? from : to));
  if (empty.length) return { ok: false, reason: 'empty', which: empty };
  const bad = (['from', 'to'] as const).filter((k) => !isWordShape(k === 'from' ? from : to, lang));
  if (bad.length) return { ok: false, reason: 'invalid-chars', which: bad };
  const fl = wordLength(from);
  const tl = wordLength(to);
  if (fl !== tl) return { ok: false, reason: 'length-mismatch', fromLength: fl, toLength: tl };
  if (!supported.includes(fl)) return { ok: false, reason: 'unsupported-length', length: fl, supported };
  return { ok: true, from, to, length: fl };
}

export interface UnknownWord {
  which: 'from' | 'to';
  word: string;
  suggestions: string[];
}

export interface NoPathDiagnosis {
  fromComponentSize: number;
  toComponentSize: number;
  /** Words with no neighbours at all. */
  fromIsolated: boolean;
  toIsolated: boolean;
  /** Reachable word (from start) closest to the target by Hamming distance. */
  closest: { word: string; hammingToTarget: number; stepsFromStart: number; path: string[] };
  /** Other targets reachable from the start that look like the target (closest first). */
  nearTarget: string[];
  /** Other starts that can reach the target and look like the start. */
  nearStart: string[];
}

export type SolveResult =
  | Exclude<PreflightResult, { ok: true }>
  | { ok: false; reason: 'unknown-word'; unknown: UnknownWord[] }
  | ({ ok: false; reason: 'no-path'; from: string; to: string } & NoPathDiagnosis)
  | {
      ok: true;
      from: string;
      to: string;
      /** moves on a shortest ladder (0 if from === to) */
      distance: number;
      /** total number of shortest ladders */
      count: number;
      /** enumerated shortest ladders (words incl. endpoints), alphabetical, <= cap */
      paths: string[][];
      truncated: boolean;
      /** least obscure of the shortest ladders */
      best: string[];
      /** ladder through familiar words (may be longer than distance) */
      common: { path: string[]; distance: number; mode: CommonPathMode } | null;
      /** layered DAG of shortest ladders for drawing a path graph */
      layers: string[][];
      edges: [string, string][];
    };

export interface SolveOptions {
  /** max enumerated shortest paths (default 200) */
  cap?: number;
  /** compute the common-word ladder (default true) */
  common?: boolean;
}

/** Full solver: all shortest ladders + common ladder, or a diagnosis of why there is none. */
export function solve(g: WordGraph, fromRaw: string, toRaw: string, opts: SolveOptions = {}): SolveResult {
  const lex = g.lex;
  const pre = preflight(fromRaw, toRaw, { lang: lex.lang, supported: [g.length] });
  if (!pre.ok) return pre;
  const unknown: UnknownWord[] = [];
  if (!lex.has(pre.from)) unknown.push({ which: 'from', word: pre.from, suggestions: suggestWords(lex, pre.from) });
  if (!lex.has(pre.to)) unknown.push({ which: 'to', word: pre.to, suggestions: suggestWords(lex, pre.to) });
  if (unknown.length) return { ok: false, reason: 'unknown-word', unknown };
  const a = g.id(pre.from);
  const b = g.id(pre.to);
  const from = g.display(a);
  const to = g.display(b);
  const all = allShortestPaths(g, a, b, { cap: opts.cap ?? 200 });
  if (all.distance < 0) return { ok: false, reason: 'no-path', from, to, ...diagnoseNoPath(g, a, b) };
  const best = bestPathInDag(g, all.dag, a, b)!;
  let common: { path: string[]; distance: number; mode: CommonPathMode } | null = null;
  if (opts.common !== false) {
    const c = commonPath(g, a, b);
    if (c) common = { path: toWords(g, c.path), distance: c.distance, mode: c.mode };
  }
  return {
    ok: true,
    from,
    to,
    distance: all.distance,
    count: all.count,
    paths: all.paths.map((p) => toWords(g, p)),
    truncated: all.truncated,
    best: toWords(g, best),
    common,
    layers: all.dag.layers.map((l) => toWords(g, l)),
    edges: all.dag.edges.map(([u, v]) => [g.display(u), g.display(v)] as [string, string]),
  };
}

/** Why a and b (both valid words, same length) are not connected. */
export function diagnoseNoPath(g: WordGraph, a: number, b: number): NoPathDiagnosis {
  const cc = components(g);
  const ca = cc.comp[a]!;
  const cb = cc.comp[b]!;
  const target = g.word(b);
  const start = g.word(a);
  const rank = (i: number, ref: string) => hamming(g.word(i), ref) + tierWeight(g.tier(i)) * 0.5;
  const inA: number[] = [];
  const inB: number[] = [];
  for (let i = 0; i < g.n; i++) {
    if (cc.comp[i] === ca) inA.push(i);
    else if (cc.comp[i] === cb) inB.push(i);
  }
  const byTarget = inA.filter((i) => i !== a).sort((x, y) => rank(x, target) - rank(y, target) || x - y);
  const byStart = inB.filter((i) => i !== b).sort((x, y) => rank(x, start) - rank(y, start) || x - y);
  // Closest by pure Hamming; ties -> fewer steps from start, then commonness.
  const dist = bfs(g, a);
  let bestI = a;
  for (const i of inA) {
    const h = hamming(g.word(i), target);
    const hb = hamming(g.word(bestI), target);
    if (h < hb || (h === hb && (dist[i]! < dist[bestI]! || (dist[i] === dist[bestI] && g.tier(i) < g.tier(bestI))))) bestI = i;
  }
  const path = shortestPath(g, a, bestI)!;
  return {
    fromComponentSize: cc.sizes[ca]!,
    toComponentSize: cc.sizes[cb]!,
    fromIsolated: g.degree(a) === 0,
    toIsolated: g.degree(b) === 0,
    closest: {
      word: g.display(bestI),
      hammingToTarget: hamming(g.word(bestI), target),
      stepsFromStart: path.length - 1,
      path: toWords(g, path),
    },
    nearTarget: toWords(g, byTarget.slice(0, 5)),
    nearStart: toWords(g, byStart.slice(0, 5)),
  };
}

/** Word mode for the solver: neighbours of a word grouped by changed position. */
export function wordInfo(g: WordGraph, wordRaw: string) {
  const key = normalizeWord(wordRaw, g.lex.lang);
  const i = g.id(key);
  if (i < 0) return { word: key, known: false as const, suggestions: suggestWords(g.lex, key) };
  const word = g.display(i);
  const kc = chars(key);
  const byPosition: string[][] = Array.from({ length: g.length }, () => []);
  for (const j of g.neighbors(i)) {
    const w = chars(g.word(j));
    for (let p = 0; p < w.length; p++) if (w[p] !== kc[p]) byPosition[p]!.push(g.display(j));
  }
  const cc = components(g);
  return {
    word,
    known: true as const,
    tier: g.tier(i),
    degree: g.degree(i),
    neighbors: toWords(g, Array.from(g.neighbors(i))),
    byPosition,
    componentSize: cc.sizes[cc.comp[i]!]!,
    inLargestComponent: cc.comp[i] === cc.largest,
  };
}
