import { chars } from './language';
import { COMMON_MAX_TIER, type Lexicon } from './lexicon';

/**
 * Word graph for one lexicon (any language). Nodes = word ids (sorted keys), edges = words
 * that differ in exactly one letter (code point). Built from wildcard buckets ("c_ld", "co_d", ...):
 * two same-length words are neighbours iff they share exactly one bucket.
 * Adjacency is stored as CSR (offsets + flat Int32Array), neighbours sorted by id.
 */
export class WordGraph {
  readonly n: number;
  readonly length: number;
  /** CSR: neighbours of i are adj[offsets[i] .. offsets[i+1]) */
  readonly offsets: Int32Array;
  readonly adj: Int32Array;
  private readonly buckets: Map<string, Int32Array>;
  private masks = new Map<number, Uint8Array>();

  constructor(readonly lex: Lexicon) {
    const words = lex.words;
    const n = (this.n = words.length);
    const L = (this.length = lex.length);
    const tmp = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const cs = chars(words[i]!);
      for (let p = 0; p < L; p++) {
        const key = wildcard(cs, p);
        const b = tmp.get(key);
        if (b) b.push(i);
        else tmp.set(key, [i]);
      }
    }
    const deg = new Int32Array(n);
    this.buckets = new Map();
    for (const [k, b] of tmp) {
      if (b.length > 1) for (const i of b) deg[i]! += b.length - 1;
      this.buckets.set(k, Int32Array.from(b));
    }
    const offsets = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i]! + deg[i]!;
    const adj = new Int32Array(offsets[n]!);
    const fill = offsets.slice(0, n);
    for (const b of this.buckets.values()) {
      if (b.length < 2) continue;
      for (const i of b) for (const j of b) if (i !== j) adj[fill[i]!++] = j;
    }
    for (let i = 0; i < n; i++) adj.subarray(offsets[i]!, offsets[i + 1]!).sort();
    this.offsets = offsets;
    this.adj = adj;
  }

  /** Cached graph per lexicon object. */
  static for(lex: Lexicon): WordGraph {
    let g = graphCache.get(lex);
    if (!g) graphCache.set(lex, (g = new WordGraph(lex)));
    return g;
  }

  get edgeCount(): number {
    return this.adj.length / 2;
  }
  id(word: string): number {
    return this.lex.id(word);
  }
  /** matching key of word i (use for comparisons) */
  word(i: number): string {
    return this.lex.words[i]!;
  }
  /** display form of word i (use for output) */
  display(i: number): string {
    return this.lex.display(i);
  }
  tier(i: number): number {
    return this.lex.tiers[i]!;
  }
  neighbors(i: number): Int32Array {
    return this.adj.subarray(this.offsets[i]!, this.offsets[i + 1]!);
  }
  degree(i: number): number {
    return this.offsets[i + 1]! - this.offsets[i]!;
  }
  /** Neighbour words (display forms, sorted by key) of a word; [] for unknown words. */
  neighborWords(word: string, maxTier?: number): string[] {
    const i = this.id(word);
    if (i < 0) return [];
    const out: string[] = [];
    for (const j of this.neighbors(i)) if (maxTier === undefined || this.tier(j) <= maxTier) out.push(this.display(j));
    return out;
  }
  /**
   * Words (display forms) matching a wildcard pattern with exactly one '_' (e.g. "c_ld").
   * Works for any string of the right length, including words not in the list.
   */
  bucket(pattern: string): string[] {
    const b = this.buckets.get(this.lex.key(pattern));
    return b ? Array.from(b, (i) => this.display(i)) : [];
  }
  /** Valid words (display forms) one letter away from `word` (which need not be in the list). */
  oneAway(word: string): string[] {
    const key = this.lex.key(word);
    const cs = chars(key);
    const out = new Set<number>();
    for (let p = 0; p < cs.length; p++) {
      const b = this.buckets.get(wildcard(cs, p));
      if (b) for (const i of b) if (this.word(i) !== key) out.add(i);
    }
    return [...out].sort((x, y) => x - y).map((i) => this.display(i));
  }
  /** Node mask: 1 for words with tier <= maxTier (cached per tier). */
  tierMask(maxTier = COMMON_MAX_TIER): Uint8Array {
    let m = this.masks.get(maxTier);
    if (!m) {
      m = new Uint8Array(this.n);
      for (let i = 0; i < this.n; i++) m[i] = this.lex.tiers[i]! <= maxTier ? 1 : 0;
      this.masks.set(maxTier, m);
    }
    return m;
  }
}

const graphCache = new WeakMap<Lexicon, WordGraph>();

function wildcard(cs: string[], p: number): string {
  let k = '';
  for (let i = 0; i < cs.length; i++) k += i === p ? '_' : cs[i];
  return k;
}

/** Number of letter positions (code points) where two words differ (Infinity if lengths differ). */
export function hamming(a: string, b: string): number {
  const x = chars(a);
  const y = chars(b);
  if (x.length !== y.length) return Infinity;
  let d = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) d++;
  return d;
}
