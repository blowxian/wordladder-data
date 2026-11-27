/**
 * Build Russian lexicon assets public/lex/ru/{3..7}.txt + manifest.json from data/raw/.
 * usage: tsx tools/data/build-ru.ts   (after `tsx tools/data/fetch.ts --lang=ru`)
 *
 * big    = OpenCorpora NOUN lemmas (animate + inanimate) whose dictionary form is nominative
 *          singular, lowercase Cyrillic only (no hyphen/space/digits => no compounds,
 *          no abbreviations), 3..7 letters, without the tags in EXCLUDE_TAGS (proper names,
 *          abbreviations, slang, informal, archaic, erroneous, distorted, pluralia tantum),
 *          minus the Russian blocklist (tools/data/blocklist-extra-ru.txt).
 * tier   = frequency rank of the noun among all `big` nouns, using Hermit Dave FrequencyWords
 *          ru 2018 (OpenSubtitles) word-form counts summed over the lemma's inflected forms.
 *          A form shared by several lexemes (e.g. "были": быль/быть) is split between them in
 *          proportion to their unambiguous evidence (a few EM rounds), so homographs of
 *          function words or verbs do not inflate rare nouns. Ranks map onto the engine's
 *          10..99 scale (RANK_TIERS); tier <= 35 = "common". Words in tools/data/demote-ru.txt
 *          (subtitle transliterations, name-like homographs, crude words) are capped at tier 60.
 * Display forms keep ё where OpenCorpora writes it (ёж, ёлка); matching folds ё -> е.
 * The OpenCorpora dump (~280 MB unpacked) is stream-decompressed with the system bunzip2.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { COMMON_MAX_TIER, makeLexicon, OBSCURE_TIER, serializeLexicon, type LexEntry } from '../../src/engine/lexicon';
import { FREQ_RU_FILE, OPENCORPORA_FILE, RAW_DIR } from './sources';
import { ROOT } from './lib';
import { loadRuBlocklist } from './blocklist';

export const LENGTHS_RU = [3, 4, 5, 6, 7];
/** Lexeme-level OpenCorpora grammemes that exclude a noun lemma. */
export const EXCLUDE_TAGS = [
  'Name', 'Surn', 'Patr', 'Geox', 'Orgn', 'Trad', // proper nouns / trademarks
  'Abbr', 'Init', // abbreviations, initials
  'Infr', 'Slng', 'Arch', 'Erro', 'Dist', // informal, slang, archaic, erroneous, distorted
  'Pltm', // pluralia tantum: dictionary form is not singular (сани, ножницы)
];
const PROPER_TAGS = ['Name', 'Surn', 'Patr', 'Geox', 'Orgn', 'Trad'];
/**
 * A form's contribution to a noun is capped at FORM_CAP x the count of the noun's most frequent
 * unambiguous form (or of its dictionary form when it has none), so a homograph of a very
 * frequent word (посол: "после"; пот: "потом"; знать: infinitive) cannot dominate the noun's score.
 */
const FORM_CAP = 3;
/** Words in tools/data/demote-ru.txt stay valid but get at least this tier (never "common"). */
export const DEMOTE_TIER = 60;

/** One word per line, '#' comments, folded (ё -> е). */
function loadWordList(rel: string): Set<string> {
  return new Set(
    readFileSync(resolve(ROOT, rel), 'utf8')
      .split('\n')
      .map((l) => fold(l.replace(/#.*$/, '').trim()))
      .filter(Boolean),
  );
}
/**
 * Frequency rank (1 = most frequent noun) -> tier. ranks <= 6000 are "common" (tier <= 35),
 * ranks <= 4500 "very common" (tier <= 20, eligible as daily endpoints).
 * Nouns never seen in the corpus get OBSCURE_TIER (99).
 */
export const RANK_TIERS: [number, number][] = [
  [1500, 10],
  [4500, 20],
  [6000, 35],
  [9000, 40],
  [13000, 50],
  [18000, 55],
  [25000, 60],
  [35000, 70],
  [50000, 80],
  [Infinity, 95],
];
const CYR = /^[а-яё]+$/;
const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
const len = (s: string) => Array.from(s).length;

interface Unit {
  key: string; // `${POS}|${folded lemma}`
  noun: boolean; // at least one member lemma is an eligible noun
  display: string; // display form of the first eligible noun lemma
  forms: Set<string>;
}

async function readFreq(): Promise<Map<string, number>> {
  const freq = new Map<string, number>();
  const rl = createInterface({ input: createReadStream(resolve(ROOT, RAW_DIR, FREQ_RU_FILE), 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    const sp = line.lastIndexOf(' ');
    if (sp < 1) continue;
    const w = fold(line.slice(0, sp));
    if (!CYR.test(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + Number(line.slice(sp + 1)));
  }
  return freq;
}

async function readOpenCorpora(freq: Map<string, number>) {
  const units: Unit[] = [];
  const unitIndex = new Map<string, number>();
  const formUnits = new Map<string, number[]>();
  const proc = spawn('bunzip2', ['-c', resolve(ROOT, RAW_DIR, OPENCORPORA_FILE)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const rl = createInterface({ input: proc.stdout, crlfDelay: Infinity });
  let lemma: string[] = [];
  let lemmas = 0;
  let nounLemmas = 0;
  const excluded: Record<string, number> = {};
  const flush = () => {
    if (!lemma.length) return;
    lemmas++;
    const [head, ...rest] = lemma;
    lemma = [];
    const tab = head!.indexOf('\t');
    const lemmaForm = head!.slice(0, tab).toLowerCase();
    const tags = head!.slice(tab + 1);
    const [lexTags = '', formTags = ''] = tags.split(' ');
    const pos = lexTags.split(',')[0]!;
    const lexSet = new Set(lexTags.split(','));
    const formSet = new Set(formTags.split(','));
    let eligible = false;
    if (pos === 'NOUN') {
      nounLemmas++;
      const bad = EXCLUDE_TAGS.find((t) => lexSet.has(t) || formSet.has(t));
      if (bad) excluded[bad] = (excluded[bad] ?? 0) + 1;
      else if (!formSet.has('sing') || !formSet.has('nomn')) excluded['not-nomn-sing'] = (excluded['not-nomn-sing'] ?? 0) + 1;
      else if (!CYR.test(lemmaForm)) excluded['non-cyrillic'] = (excluded['non-cyrillic'] ?? 0) + 1;
      else eligible = true;
    }
    // proper-noun lemmas (Мелисса, Камерон) form their own units so they compete for shared forms
    const proper = pos === 'NOUN' && PROPER_TAGS.some((t) => lexSet.has(t));
    const key = `${proper ? 'PROPN' : pos}|${fold(lemmaForm)}`;
    let u = unitIndex.get(key);
    if (u === undefined) {
      u = units.length;
      unitIndex.set(key, u);
      units.push({ key, noun: false, display: '', forms: new Set() });
    }
    const unit = units[u]!;
    if (eligible && !unit.noun) {
      unit.noun = true;
      unit.display = lemmaForm;
    }
    for (const line of [head!, ...rest]) {
      const t = line.indexOf('\t');
      const ft = line.slice(t + 1);
      if (/\b(Erro|Dist)\b/.test(ft)) continue;
      const f = fold(line.slice(0, t));
      if (!freq.has(f) || unit.forms.has(f)) continue;
      unit.forms.add(f);
      const list = formUnits.get(f);
      if (!list) formUnits.set(f, [u]);
      else if (!list.includes(u)) list.push(u);
    }
  };
  for await (const line of rl) {
    if (!line) flush();
    else if (/^\d+$/.test(line)) flush();
    else lemma.push(line);
  }
  flush();
  return { units, formUnits, lemmas, nounLemmas, excluded };
}

/** Lexeme frequency: sum of its forms' counts, ambiguous forms split by EM on lexeme priors. */
function lexemeScores(units: Unit[], formUnits: Map<string, number[]>, freq: Map<string, number>): Float64Array {
  let prior = new Float64Array(units.length);
  for (const [f, us] of formUnits) if (us.length === 1) prior[us[0]!]! += freq.get(f)!;
  for (let i = 0; i < prior.length; i++) prior[i]! += 1;
  let score = prior;
  for (let round = 0; round < 4; round++) {
    score = new Float64Array(units.length);
    for (const [f, us] of formUnits) {
      const c = freq.get(f)!;
      if (us.length === 1) {
        score[us[0]!]! += c;
        continue;
      }
      let tot = 0;
      for (const u of us) tot += prior[u]!;
      for (const u of us) score[u]! += (c * prior[u]!) / tot;
    }
    prior = score.map((x) => x + 1);
  }
  // final pass with per-noun caps
  const unambMax = new Float64Array(units.length);
  for (const [f, us] of formUnits) if (us.length === 1) unambMax[us[0]!] = Math.max(unambMax[us[0]!]!, freq.get(f)!);
  const out = new Float64Array(units.length);
  for (const [f, us] of formUnits) {
    const c = freq.get(f)!;
    let tot = 0;
    for (const u of us) tot += prior[u]!;
    for (const u of us) {
      const share = us.length === 1 ? c : (c * prior[u]!) / tot;
      const unit = units[u]!;
      // no unambiguous form at all: cap by the dictionary form's own count
      const base = unambMax[u]! > 0 ? unambMax[u]! : (freq.get(fold(unit.display)) ?? 0) / (formUnits.get(fold(unit.display))?.length ?? 1);
      out[u]! += unit.noun ? Math.min(share, FORM_CAP * base) : share;
    }
  }
  return out;
}

export function tierForRank(rank: number, score: number): number {
  if (score < 1) return OBSCURE_TIER;
  for (const [maxRank, tier] of RANK_TIERS) if (rank <= maxRank) return tier;
  return 95;
}

async function main() {
  const t0 = performance.now();
  const freq = await readFreq();
  const { units, formUnits, lemmas, nounLemmas, excluded } = await readOpenCorpora(freq);
  const score = lexemeScores(units, formUnits, freq);
  const blocker = loadRuBlocklist();
  const blockedWords: string[] = [];
  const nouns: { display: string; key: string; score: number }[] = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    if (!u.noun) continue;
    const key = fold(u.display);
    const L = len(key);
    if (L < 3 || L > 7) continue;
    if (blocker.blocked(key)) {
      blockedWords.push(u.display);
      continue;
    }
    nouns.push({ display: u.display, key, score: score[i]! });
  }
  // rank all eligible nouns of lengths 3..7 together (ties broken alphabetically for determinism)
  nouns.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const byLength = new Map<number, LexEntry[]>();
  const demote = loadWordList('tools/data/demote-ru.txt');
  let demoted = 0;
  nouns.forEach((n, r) => {
    const L = len(n.key);
    if (!byLength.has(L)) byLength.set(L, []);
    const tier = tierForRank(r + 1, n.score);
    if (demote.has(n.key) && tier < DEMOTE_TIER) demoted++;
    byLength.get(L)!.push({ word: n.display, tier: demote.has(n.key) ? Math.max(tier, DEMOTE_TIER) : tier });
  });
  blockedWords.sort();
  writeFileSync(
    resolve(ROOT, 'data/blocklist-ru.txt'),
    '# Russian words removed by tools/data/build-ru.ts (rules: tools/data/blocklist-extra-ru.txt).\n' +
      '# Generated; do not edit. One OpenCorpora noun per line.\n' +
      blockedWords.join('\n') +
      '\n',
  );
  const outDir = resolve(ROOT, 'public/lex/ru');
  mkdirSync(outDir, { recursive: true });
  const manifest: Record<string, unknown> = {};
  for (const L of LENGTHS_RU) {
    const lex = makeLexicon(byLength.get(L) ?? [], { lang: 'ru', length: L });
    const text = serializeLexicon(lex, [
      `wordladder.games Russian ${L}-letter noun lexicon (${lex.words.length} words, ${lex.commonCount} common)`,
      'Sources: OpenCorpora dictionary (CC BY-SA 3.0) + Hermit Dave FrequencyWords ru 2018 / OpenSubtitles (CC BY-SA 4.0).',
      'This list: CC BY-SA 4.0, wordladder.games. See /about/.',
      '=N lines mark the frequency tier of the words below (10 most common ... 95 rare, 99 unseen in the corpus).',
    ]);
    const file = `${L}.txt`;
    writeFileSync(resolve(outDir, file), text);
    const bytes = Buffer.byteLength(text);
    const gz = gzipSync(text, { level: 9 }).length;
    const tiers: Record<string, number> = {};
    for (const t of lex.tiers) tiers[t] = (tiers[t] ?? 0) + 1;
    const blocked = blockedWords.filter((w) => len(w) === L).length;
    manifest[L] = {
      file,
      words: lex.words.length,
      common: lex.commonCount,
      blocked,
      tiers,
      bytes,
      gzip: gz,
      sha256: createHash('sha256').update(text).digest('hex').slice(0, 16),
    };
    console.log(`${L}: ${lex.words.length} words (${lex.commonCount} common, ${blocked} blocked) ${bytes} B, ${gz} B gz`);
  }
  writeFileSync(
    resolve(outDir, 'manifest.json'),
    JSON.stringify(
      { lang: 'ru', version: 1, commonMaxTier: COMMON_MAX_TIER, license: 'CC BY-SA 4.0', lengths: manifest },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `OpenCorpora lemmas ${lemmas}, noun lemmas ${nounLemmas}, excluded ${JSON.stringify(excluded)}; ` +
      `eligible 3..7-letter nouns ${nouns.length}, blocked ${blockedWords.length}, demoted ${demoted}; ${Math.round(performance.now() - t0)} ms`,
  );
  if (process.argv.includes('--dump')) {
    writeFileSync(
      resolve(ROOT, RAW_DIR, 'ru-noun-ranks.tsv'),
      nouns.map((n, r) => `${r + 1}\t${n.display}\t${Math.round(n.score)}`).join('\n') + '\n',
    );
  }
}

main();
