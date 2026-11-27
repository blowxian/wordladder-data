/**
 * Word-graph statistics for the /data/ page -> data/stats/<lang>.json (+ CSV).
 * usage: tsx tools/data/stats.ts [--lang=en]   (lengths taken from public/lex/<lang>/manifest.json)
 * Exact all-pairs BFS (every node of every component), so the longest shortest ladders
 * and mean distances are exact, not sampled. Deterministic: same lexicon -> same file.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { WordGraph } from '../../src/engine/graph';
import { COMMON_MAX_TIER } from '../../src/engine/lexicon';
import { bestShortestPath, components, toWords } from '../../src/engine/search';
import { solve } from '../../src/engine/solve';
import { graphFromDisk, ROOT } from './lib';

const LANG = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) ?? 'en';

interface ScopeStats {
  words: number;
  edges: number;
  meanDegree: number;
  isolated: number;
  isolatedShare: number;
  components: number;
  componentsSize2Plus: number;
  largestComponent: number;
  largestShare: number;
  secondComponent: number;
  /** longest shortest ladder (moves) anywhere in this graph */
  diameter: number;
  diameterPairs: number;
  diameterExamples: [string, string][];
  diameterLadder: string[];
  /** exact mean shortest distance (moves) over all unordered pairs in the largest component */
  meanDistance: number;
  /** histogram over unordered pairs in the largest component: distance -> pairs */
  distanceHistogram: Record<string, number>;
  mostConnected: [string, number][];
  ms: number;
}

function scopeStats(g: WordGraph, mask: Uint8Array | null): ScopeStats {
  const t0 = performance.now();
  const n = g.n;
  const on = (i: number) => !mask || mask[i] === 1;
  const { offsets, adj } = g;
  const deg = new Int32Array(n);
  let words = 0;
  let degSum = 0;
  let isolated = 0;
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue;
    words++;
    let d = 0;
    for (let k = offsets[i]!; k < offsets[i + 1]!; k++) if (on(adj[k]!)) d++;
    deg[i] = d;
    degSum += d;
    if (d === 0) isolated++;
  }
  const cc = components(g, mask);
  const sizes = [...cc.sizes].sort((a, b) => b - a);
  const dist = new Int32Array(n);
  const stamp = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let diameter = 0;
  let diameterPairs = 0;
  let examples: [number, number][] = [];
  const hist: number[] = [];
  let sum = 0;
  let pairs = 0;
  for (let s = 0; s < n; s++) {
    if (!on(s) || deg[s] === 0) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = s;
    stamp[s] = s;
    dist[s] = 0;
    const inLargest = cc.comp[s] === cc.largest;
    while (head < tail) {
      const u = q[head++]!;
      const du = dist[u]!;
      for (let k = offsets[u]!, e = offsets[u + 1]!; k < e; k++) {
        const v = adj[k]!;
        if (stamp[v] === s || (mask && !mask[v])) continue;
        stamp[v] = s;
        const dv = (dist[v] = du + 1);
        q[tail++] = v;
        if (v > s) {
          if (inLargest) {
            hist[dv] = (hist[dv] ?? 0) + 1;
            sum += dv;
            pairs++;
          }
          if (dv > diameter) {
            diameter = dv;
            diameterPairs = 0;
            examples = [];
          }
          if (dv === diameter) {
            diameterPairs++;
            if (examples.length < 200) examples.push([s, v]);
          }
        }
      }
    }
  }
  // prefer examples made of familiar words
  const fam = (p: [number, number]) => g.tier(p[0]) + g.tier(p[1]);
  examples.sort((x, y) => fam(x) - fam(y) || x[0] - y[0] || x[1] - y[1]);
  const ex = examples.slice(0, 5);
  const ladder = ex.length ? toWords(g, bestShortestPath(g, ex[0]![0], ex[0]![1], { mask })!) : [];
  const ranked: number[] = [];
  for (let i = 0; i < n; i++) if (on(i)) ranked.push(i);
  ranked.sort((a, b) => deg[b]! - deg[a]! || a - b);
  const histogram: Record<string, number> = {};
  hist.forEach((c, d) => c && (histogram[d] = c));
  return {
    words,
    edges: degSum / 2,
    meanDegree: round(degSum / Math.max(1, words), 2),
    isolated,
    isolatedShare: round(isolated / Math.max(1, words), 4),
    components: cc.count,
    componentsSize2Plus: cc.sizes.filter((s) => s >= 2).length,
    largestComponent: sizes[0] ?? 0,
    largestShare: round((sizes[0] ?? 0) / Math.max(1, words), 4),
    secondComponent: sizes[1] ?? 0,
    diameter,
    diameterPairs,
    diameterExamples: ex.map(([a, b]) => [g.display(a), g.display(b)]),
    diameterLadder: ladder,
    meanDistance: round(sum / Math.max(1, pairs), 3),
    distanceHistogram: histogram,
    mostConnected: ranked.slice(0, 10).map((i) => [g.display(i), deg[i]!]),
    ms: Math.round(performance.now() - t0),
  };
}

function round(x: number, d: number): number {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

const manifest = JSON.parse(readFileSync(resolve(ROOT, `public/lex/${LANG}/manifest.json`), 'utf8'));
const LENGTHS = Object.keys(manifest.lengths).map(Number).sort((a, b) => a - b);
const out: Record<string, unknown> = {};
const csv = ['length,scope,words,edges,mean_degree,isolated,components,largest_component,largest_share,diameter,diameter_pairs,mean_distance'];
for (const L of LENGTHS) {
  const g = graphFromDisk(L, LANG);
  const big = scopeStats(g, null);
  const common = scopeStats(g, g.tierMask(COMMON_MAX_TIER));
  const m = manifest.lengths[L];
  out[L] = { asset: { file: `/lex/${LANG}/${m.file}`, bytes: m.bytes, gzip: m.gzip }, big, common };
  for (const [scope, s] of [['big', big], ['common', common]] as const)
    csv.push(
      [L, scope, s.words, s.edges, s.meanDegree, s.isolated, s.components, s.largestComponent, s.largestShare, s.diameter, s.diameterPairs, s.meanDistance].join(','),
    );
  console.log(
    `${L}: big ${big.words}w cc=${big.components} largest=${(big.largestShare * 100).toFixed(1)}% diam=${big.diameter} (${big.diameterExamples[0]?.join('->')}) mean=${big.meanDistance} iso=${big.isolated} [${big.ms}ms] | common ${common.words}w largest=${(common.largestShare * 100).toFixed(1)}% diam=${common.diameter} (${common.diameterExamples[0]?.join('->')}) mean=${common.meanDistance} iso=${common.isolated}`,
  );
}
/** Classic puzzles of a language, computed on our lists (never trusted from memory). */
const CLASSICS: Record<string, [string, string, string][]> = {
  ru: [
    ['муха', 'слон', 'the classic: «сделать из мухи слона»'],
    ['день', 'ночь', ''],
    ['лес', 'сад', ''],
    ['коза', 'волк', ''],
    ['лужа', 'море', ''],
    ['зима', 'лето', ''],
    ['река', 'море', ''],
    ['ноль', 'плюс', ''],
    ['нуль', 'плюс', 'spelling variant of ноль'],
    ['мгла', 'тьма', ''],
    ['сон', 'явь', ''],
    ['рука', 'нога', ''],
    ['кот', 'пёс', ''],
  ],
};

function classicResult(from: string, to: string, note: string) {
  const L = Array.from(from).length;
  if (Array.from(to).length !== L) return { from, to, note, ok: false, reason: 'length-mismatch' };
  const g = graphFromDisk(L, LANG);
  const r = solve(g, from, to, { cap: 50 });
  if (!r.ok) {
    const x = r as unknown as Record<string, unknown>;
    return {
      from, to, note, ok: false, reason: r.reason,
      fromComponentSize: x.fromComponentSize, toComponentSize: x.toComponentSize,
      fromIsolated: x.fromIsolated, toIsolated: x.toIsolated,
    };
  }
  return {
    from, to, note, ok: true,
    moves: r.distance,
    shortestLadders: r.count,
    best: r.best,
    common: r.common ? { moves: r.common.distance, mode: r.common.mode, ladder: r.common.path } : null,
  };
}

const classics = (CLASSICS[LANG] ?? []).map(([a, b, n]) => classicResult(a, b, n));
for (const c of classics)
  console.log(`classic ${c.from}->${c.to}: ${c.ok ? `${(c as { moves: number }).moves} moves` : (c as { reason: string }).reason}`);

const BIG_DEF: Record<string, string> = {
  en: 'full validation list (ENABLE + SCOWL<=70, minus blocklist)',
  ru: 'full validation list (OpenCorpora common nouns, nominative singular, minus blocklist)',
};
const COMMON_DEF: Record<string, string> = {
  en: `words with SCOWL tier <= ${COMMON_MAX_TIER}; graph induced on common words only`,
  ru: `words with frequency tier <= ${COMMON_MAX_TIER} (top 6,000 nouns by OpenSubtitles frequency, minus demote-ru.txt); graph induced on common words only`,
};

const doc = {
  lang: LANG,
  generatedBy: 'npm run data (tools/data/stats.ts)',
  definitions: {
    move: 'one letter changed; a ladder from A to B with k moves has k+1 words',
    big: BIG_DEF[LANG] ?? 'full validation list',
    common: COMMON_DEF[LANG] ?? `words with tier <= ${COMMON_MAX_TIER}; graph induced on common words only`,
    diameter: 'longest shortest ladder between two connected words (exact, all-pairs BFS)',
    meanDistance: 'exact mean shortest ladder length over all unordered pairs in the largest component',
    isolated: 'words with zero one-letter neighbours',
  },
  lengths: out,
  ...(classics.length ? { classics } : {}),
};
const dir = resolve(ROOT, 'data/stats');
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, `${LANG}.json`), JSON.stringify(doc, (k, v) => (k === 'ms' ? undefined : v), 2) + '\n');
writeFileSync(resolve(dir, `${LANG}.csv`), csv.join('\n') + '\n');
const gz = Object.fromEntries(LENGTHS.map((L) => [L, manifest.lengths[L].gzip]));
console.log('asset gzip bytes', gz, 'stats json gz', gzipSync(JSON.stringify(doc)).length);
