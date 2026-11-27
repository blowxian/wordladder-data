import type { WordGraph } from './graph';
import { familyMask, safeMask } from './family';
import { COMMON_MAX_TIER } from './lexicon';

/**
 * Node filter for restricted searches: mask[i] = 1 means word i may be used.
 * Endpoints (start/target) are always allowed even when masked out.
 */
export type Mask = Uint8Array | null | undefined;

export interface SearchOptions {
  mask?: Mask;
}

/** BFS distances from `src` (in moves). -1 = unreachable. Stops early at `maxDepth`. */
export function bfs(g: WordGraph, src: number, opts: SearchOptions & { maxDepth?: number } = {}): Int32Array {
  const { mask } = opts;
  const maxDepth = opts.maxDepth ?? Infinity;
  const dist = new Int32Array(g.n).fill(-1);
  if (src < 0 || src >= g.n) return dist;
  const q = new Int32Array(g.n);
  let head = 0;
  let tail = 0;
  q[tail++] = src;
  dist[src] = 0;
  const { offsets, adj } = g;
  while (head < tail) {
    const u = q[head++]!;
    const du = dist[u]!;
    if (du >= maxDepth) continue;
    for (let k = offsets[u]!, e = offsets[u + 1]!; k < e; k++) {
      const v = adj[k]!;
      if (dist[v] !== -1 || (mask && !mask[v])) continue;
      dist[v] = du + 1;
      q[tail++] = v;
    }
  }
  return dist;
}

/**
 * Bidirectional BFS: one shortest path a..b (ids, inclusive), or null.
 * Level-synchronous, expands the smaller frontier; the first meeting is optimal.
 */
export function shortestPath(g: WordGraph, a: number, b: number, opts: SearchOptions = {}): number[] | null {
  if (a < 0 || b < 0) return null;
  if (a === b) return [a];
  const { mask } = opts;
  const ok = (v: number) => !mask || mask[v] === 1 || v === a || v === b;
  const parA = new Int32Array(g.n).fill(-2);
  const parB = new Int32Array(g.n).fill(-2);
  parA[a] = -1;
  parB[b] = -1;
  let fa = [a];
  let fb = [b];
  const { offsets, adj } = g;
  while (fa.length && fb.length) {
    const fromA = fa.length <= fb.length;
    const front = fromA ? fa : fb;
    const mine = fromA ? parA : parB;
    const other = fromA ? parB : parA;
    const next: number[] = [];
    for (const u of front) {
      for (let k = offsets[u]!, e = offsets[u + 1]!; k < e; k++) {
        const v = adj[k]!;
        if (mine[v] !== -2 || !ok(v)) continue;
        mine[v] = u;
        if (other[v] !== -2) return joinPath(parA, parB, v);
        next.push(v);
      }
    }
    if (fromA) fa = next;
    else fb = next;
  }
  return null;
}

function joinPath(parA: Int32Array, parB: Int32Array, meet: number): number[] {
  const left: number[] = [];
  for (let v = meet; v !== -1; v = parA[v]!) left.push(v);
  left.reverse();
  for (let v = parB[meet]!; v !== -1; v = parB[v]!) left.push(v);
  return left;
}

/** Shortest distance in moves, -1 if none. */
export function distance(g: WordGraph, a: number, b: number, opts: SearchOptions = {}): number {
  const p = shortestPath(g, a, b, opts);
  return p ? p.length - 1 : -1;
}

/** The layered DAG of all shortest paths from a to b. */
export interface PathDag {
  /** Moves on a shortest path; -1 if no path. */
  distance: number;
  /** layers[k] = ids at distance k from a that lie on some shortest path (sorted). */
  layers: number[][];
  /** DAG edges [from, to] between consecutive layers. */
  edges: [number, number][];
  /** Number of shortest paths (float; exact up to 2^53). */
  count: number;
  /** For each DAG node: number of shortest paths from it to b. */
  toTarget: Map<number, number>;
}

export function shortestPathDag(g: WordGraph, a: number, b: number, opts: SearchOptions = {}): PathDag {
  const empty: PathDag = { distance: -1, layers: [], edges: [], count: 0, toTarget: new Map() };
  if (a < 0 || b < 0) return empty;
  if (a === b) return { distance: 0, layers: [[a]], edges: [], count: 1, toTarget: new Map([[a, 1]]) };
  const D = distance(g, a, b, opts);
  if (D < 0) return empty;
  const mask = opts.mask ? withEndpoints(opts.mask, a, b) : null;
  const da = bfs(g, a, { mask, maxDepth: D });
  const db = bfs(g, b, { mask, maxDepth: D });
  const layers: number[][] = Array.from({ length: D + 1 }, () => []);
  for (let v = 0; v < g.n; v++) {
    const x = da[v]!;
    if (x >= 0 && db[v]! >= 0 && x + db[v]! === D) layers[x]!.push(v);
  }
  const toTarget = new Map<number, number>([[b, 1]]);
  const edges: [number, number][] = [];
  for (let k = D - 1; k >= 0; k--) {
    for (const u of layers[k]!) {
      let c = 0;
      for (const v of g.neighbors(u)) {
        const cv = toTarget.get(v);
        if (cv !== undefined && da[v] === k + 1) {
          c += cv;
          edges.push([u, v]);
        }
      }
      toTarget.set(u, c);
    }
  }
  edges.reverse();
  return { distance: D, layers, edges, count: toTarget.get(a) ?? 0, toTarget };
}

function withEndpoints(mask: Uint8Array, a: number, b: number): Uint8Array {
  if (mask[a] && mask[b]) return mask;
  const m = mask.slice();
  m[a] = 1;
  m[b] = 1;
  return m;
}

export interface AllPathsResult {
  distance: number;
  /** Total number of shortest paths (may exceed paths.length). */
  count: number;
  /** Enumerated paths (ids), alphabetical order, at most `cap`. */
  paths: number[][];
  truncated: boolean;
  dag: PathDag;
}

/** All shortest paths a..b, enumerated in alphabetical order up to `cap` (default 200). */
export function allShortestPaths(
  g: WordGraph,
  a: number,
  b: number,
  opts: SearchOptions & { cap?: number } = {},
): AllPathsResult {
  const cap = opts.cap ?? 200;
  const dag = shortestPathDag(g, a, b, opts);
  const paths: number[][] = [];
  if (dag.distance >= 0) {
    const nextOf = new Map<number, number[]>();
    for (const [u, v] of dag.edges) {
      let l = nextOf.get(u);
      if (!l) nextOf.set(u, (l = []));
      l.push(v);
    }
    for (const l of nextOf.values()) l.sort((x, y) => x - y);
    const stack: number[] = [a];
    const walk = (u: number): boolean => {
      if (paths.length >= cap) return false;
      if (u === b) {
        paths.push(stack.slice());
        return paths.length < cap;
      }
      for (const v of nextOf.get(u) ?? []) {
        stack.push(v);
        const go = walk(v);
        stack.pop();
        if (!go) return false;
      }
      return true;
    };
    walk(a);
  }
  return { distance: dag.distance, count: dag.count, paths, truncated: paths.length < dag.count, dag };
}

/** Obscurity weight of a tier in [0,1] (10 -> 0 ... 99 -> 1). */
export function tierWeight(tier: number): number {
  if (tier <= 10) return 0;
  if (tier <= 20) return 0.1;
  if (tier <= 35) return 0.2;
  if (tier <= 40) return 0.35;
  if (tier <= 50) return 0.45;
  if (tier <= 55) return 0.55;
  if (tier <= 60) return 0.6;
  if (tier <= 70) return 0.7;
  if (tier <= 80) return 0.85;
  if (tier <= 95) return 0.95;
  return 1;
}

/**
 * The least obscure shortest path: among all shortest paths, minimise the sum of
 * tierWeight over intermediate words (ties -> alphabetical). null if no path.
 */
export function bestShortestPath(g: WordGraph, a: number, b: number, opts: SearchOptions = {}): number[] | null {
  const dag = shortestPathDag(g, a, b, opts);
  return bestPathInDag(g, dag, a, b);
}

export function bestPathInDag(g: WordGraph, dag: PathDag, a: number, b: number): number[] | null {
  if (dag.distance < 0) return null;
  if (dag.distance === 0) return [a];
  const cost = new Map<number, number>([[b, 0]]);
  const next = new Map<number, number>();
  const D = dag.distance;
  const layerOf = new Map<number, number>();
  dag.layers.forEach((l, k) => l.forEach((v) => layerOf.set(v, k)));
  // family-excluded words (src/engine/family.ts) cost more than any obscurity, so a clean ladder wins when one exists
  const fam = familyMask(g);
  for (let k = D - 1; k >= 0; k--) {
    for (const u of dag.layers[k]!) {
      let best = Infinity;
      let bv = -1;
      for (const v of g.neighbors(u)) {
        if (layerOf.get(v) !== k + 1) continue;
        const c = cost.get(v)!;
        if (c < best - 1e-9) {
          best = c;
          bv = v;
        }
      }
      cost.set(u, best + (u === a ? 0 : tierWeight(g.tier(u)) + (fam[u] ? 0 : 10)));
      next.set(u, bv);
    }
  }
  const path = [a];
  for (let u = a; u !== b; ) path.push((u = next.get(u)!));
  return path;
}

export type CommonPathMode = 'common' | 'weighted';

export interface CommonPathResult {
  path: number[];
  /** 'common' = every intermediate word has tier <= maxTier; 'weighted' = fallback minimising obscurity. */
  mode: CommonPathMode;
  distance: number;
}

/**
 * A ladder that uses familiar words: shortest path inside the common tier (endpoints
 * may be anything); if none exists, a Dijkstra fallback over the full list where each
 * intermediate word costs 1 + 3 * tierWeight (so common words are strongly preferred).
 */
export function commonPath(
  g: WordGraph,
  a: number,
  b: number,
  opts: { maxTier?: number } = {},
): CommonPathResult | null {
  if (a < 0 || b < 0) return null;
  const maxTier = opts.maxTier ?? COMMON_MAX_TIER;
  const p = shortestPath(g, a, b, { mask: g.tierMask(maxTier) });
  if (p) {
    // prefer a ladder of the same length that also avoids family-excluded words
    const clean = bestShortestPath(g, a, b, { mask: safeMask(g, maxTier) });
    const path = clean && clean.length === p.length ? clean : (bestShortestPath(g, a, b, { mask: g.tierMask(maxTier) }) ?? p);
    return { path, mode: 'common', distance: path.length - 1 };
  }
  const w = weightedPath(g, a, b, (v) => 1 + 3 * tierWeight(g.tier(v)));
  return w ? { path: w, mode: 'weighted', distance: w.length - 1 } : null;
}

/** Dijkstra with node-entry costs (binary heap). */
export function weightedPath(g: WordGraph, a: number, b: number, cost: (v: number) => number): number[] | null {
  const dist = new Float64Array(g.n).fill(Infinity);
  const par = new Int32Array(g.n).fill(-1);
  const heapN: number[] = [];
  const heapD: number[] = [];
  const push = (v: number, d: number) => {
    let i = heapN.length;
    heapN.push(v);
    heapD.push(d);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapD[p]! <= d) break;
      heapN[i] = heapN[p]!;
      heapD[i] = heapD[p]!;
      i = p;
    }
    heapN[i] = v;
    heapD[i] = d;
  };
  const pop = (): [number, number] => {
    const v = heapN[0]!;
    const d = heapD[0]!;
    const lv = heapN.pop()!;
    const ld = heapD.pop()!;
    if (heapN.length) {
      let i = 0;
      const n = heapN.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && heapD[c + 1]! < heapD[c]!) c++;
        if (heapD[c]! >= ld) break;
        heapN[i] = heapN[c]!;
        heapD[i] = heapD[c]!;
        i = c;
      }
      heapN[i] = lv;
      heapD[i] = ld;
    }
    return [v, d];
  };
  dist[a] = 0;
  push(a, 0);
  while (heapN.length) {
    const [u, d] = pop();
    if (d > dist[u]!) continue;
    if (u === b) break;
    for (const v of g.neighbors(u)) {
      const nd = d + (v === b ? 1 : cost(v));
      if (nd < dist[v]!) {
        dist[v] = nd;
        par[v] = u;
        push(v, nd);
      }
    }
  }
  if (dist[b] === Infinity) return null;
  const path: number[] = [];
  for (let v = b; v !== -1; v = par[v]!) path.push(v);
  return path.reverse();
}

/** Connected components. comp[i] = component id (-1 if masked out); sizes[id]. */
export interface Components {
  comp: Int32Array;
  sizes: number[];
  /** id of the largest component (-1 if graph empty) */
  largest: number;
  count: number;
}

const compCache = new WeakMap<WordGraph, Components>();

export function components(g: WordGraph, mask?: Mask): Components {
  if (!mask) {
    const c = compCache.get(g);
    if (c) return c;
  }
  const comp = new Int32Array(g.n).fill(-1);
  const sizes: number[] = [];
  const q = new Int32Array(g.n);
  for (let s = 0; s < g.n; s++) {
    if (comp[s] !== -1 || (mask && !mask[s])) continue;
    const id = sizes.length;
    let head = 0;
    let tail = 0;
    q[tail++] = s;
    comp[s] = id;
    while (head < tail) {
      const u = q[head++]!;
      for (const v of g.neighbors(u)) {
        if (comp[v] !== -1 || (mask && !mask[v])) continue;
        comp[v] = id;
        q[tail++] = v;
      }
    }
    sizes.push(tail);
  }
  let largest = -1;
  sizes.forEach((s, i) => {
    if (largest < 0 || s > sizes[largest]!) largest = i;
  });
  const res = { comp, sizes, largest, count: sizes.length };
  if (!mask) compCache.set(g, res);
  return res;
}

/** Ids -> display forms (for output). */
export function toWords(g: WordGraph, ids: readonly number[]): string[] {
  return ids.map((i) => g.display(i));
}

/** Ids -> matching keys. */
export function toKeys(g: WordGraph, ids: readonly number[]): string[] {
  return ids.map((i) => g.word(i));
}
