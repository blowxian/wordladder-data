/**
 * Lexicon: one language x one word length.
 *
 * Asset format (`public/lex/<lang>/<length>.txt`, plain UTF-8, newline separated):
 *   # header comment lines start with '#'
 *   =10            <- tier marker: following words have this tier until the next marker
 *   able
 *   ...
 *   =20
 *   ...
 * Lines hold the DISPLAY form (e.g. Russian "ёж"); the engine matches on the normalised
 * key (language.normalize, e.g. ё -> е). Two display forms with the same key: first wins.
 * Tier (English) = SCOWL size level the word first appears in (10 = most common ... 95 =
 * rarest), 99 = only in ENABLE. Other languages map their frequency ranks onto the same
 * 10..99 scale so that tier <= 35 means "common" everywhere.
 */
import { getLanguage, isKeyShape, wordLength } from './language';

export const COMMON_MAX_TIER = 35;
/** Tier for words that are valid (ENABLE) but in no SCOWL size level. */
export const OBSCURE_TIER = 99;
export const TIERS = [10, 20, 35, 40, 50, 55, 60, 70, 80, 95, 99] as const;
export const SUPPORTED_LENGTHS = [3, 4, 5, 6, 7] as const;
/** Lengths offered as playable puzzles (7 is solver-only). */
export const PLAY_LENGTHS = [3, 4, 5, 6] as const;

export interface Lexicon {
  readonly lang: string;
  /** word length in letters (code points) */
  readonly length: number;
  /** All valid words as matching keys, sorted by code point. Index = word id used by the graph. */
  readonly words: readonly string[];
  /** Tier per word id. */
  readonly tiers: Uint8Array;
  /** word -> id */
  readonly index: ReadonlyMap<string, number>;
  /** Number of words with tier <= COMMON_MAX_TIER. */
  readonly commonCount: number;
  /** Lookups accept any input form (case, ё/е, whitespace): it is normalised first. */
  has(word: string): boolean;
  id(word: string): number;
  /** input/display form -> matching key */
  key(word: string): string;
  /** display form of word id i (e.g. "ёж" for key "еж") */
  display(i: number): string;
  /** display form of a word (input normalised); the input itself if unknown */
  displayOf(word: string): string;
  /** Tier of a word, or undefined when it is not in the list. */
  tierOf(word: string): number | undefined;
  isCommon(word: string, maxTier?: number): boolean;
}

export interface LexEntry {
  word: string;
  tier: number;
}

class LexiconImpl implements Lexicon {
  readonly index: Map<string, number>;
  readonly commonCount: number;
  private readonly norm: (s: string) => string;
  constructor(
    readonly lang: string,
    readonly length: number,
    readonly words: string[],
    readonly tiers: Uint8Array,
    private readonly displays: Map<number, string>,
  ) {
    this.norm = getLanguage(lang).normalize;
    this.index = new Map(words.map((w, i) => [w, i]));
    let c = 0;
    for (const t of tiers) if (t <= COMMON_MAX_TIER) c++;
    this.commonCount = c;
  }
  key(word: string): string {
    return this.norm(word);
  }
  display(i: number): string {
    return this.displays.get(i) ?? this.words[i]!;
  }
  displayOf(word: string): string {
    const i = this.id(word);
    return i < 0 ? word : this.display(i);
  }
  has(word: string): boolean {
    return this.id(word) >= 0;
  }
  id(word: string): number {
    return this.index.get(word) ?? this.index.get(this.norm(word)) ?? -1;
  }
  tierOf(word: string): number | undefined {
    const i = this.id(word);
    if (i < 0) return undefined;
    return this.tiers[i];
  }
  isCommon(word: string, maxTier = COMMON_MAX_TIER): boolean {
    const t = this.tierOf(word);
    return t !== undefined && t <= maxTier;
  }
}

/**
 * Build a lexicon from entries (display forms, any order). Duplicate keys keep the
 * lowest tier; the display form of the first entry with that key is kept.
 */
export function makeLexicon(entries: Iterable<LexEntry>, opts: { lang?: string; length?: number } = {}): Lexicon {
  const lang = opts.lang ?? 'en';
  const norm = getLanguage(lang).normalize;
  const best = new Map<string, number>();
  const disp = new Map<string, string>();
  let length = opts.length ?? -1;
  for (const { word, tier } of entries) {
    const key = norm(word);
    if (!isKeyShape(key, lang)) throw new Error(`invalid ${lang} word in lexicon: ${JSON.stringify(word)}`);
    const L = wordLength(key);
    if (length < 0) length = L;
    if (L !== length) throw new Error(`word ${word} does not have length ${length}`);
    const prev = best.get(key);
    if (prev === undefined || tier < prev) best.set(key, tier);
    if (!disp.has(key)) disp.set(key, word.trim());
  }
  const words = [...best.keys()].sort();
  const tiers = new Uint8Array(words.length);
  const displays = new Map<number, string>();
  words.forEach((w, i) => {
    tiers[i] = best.get(w)!;
    const d = disp.get(w)!;
    if (d !== w) displays.set(i, d);
  });
  return new LexiconImpl(lang, Math.max(length, 0), words, tiers, displays);
}

/** Convenience for tests/fixtures: words with tier 10 unless given as "word:tier". */
export function lexiconFromWords(words: Iterable<string>, lang = 'en'): Lexicon {
  const entries: LexEntry[] = [];
  for (const raw of words) {
    const [w, t] = raw.split(':');
    entries.push({ word: w!, tier: t ? Number(t) : 10 });
  }
  return makeLexicon(entries, { lang });
}

/** Parse the asset text format. */
export function parseLexicon(text: string, opts: { lang?: string; length?: number } = {}): Lexicon {
  const entries: LexEntry[] = [];
  let tier = OBSCURE_TIER;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('=')) {
      tier = Number(line.slice(1));
      if (!Number.isFinite(tier)) throw new Error(`bad tier marker ${line}`);
      continue;
    }
    entries.push({ word: line, tier });
  }
  return makeLexicon(entries, opts);
}

/** Serialize to the asset text format (grouped by tier, alphabetical within tier). */
export function serializeLexicon(lex: Lexicon, header: string[] = []): string {
  const byTier = new Map<number, string[]>();
  lex.words.forEach((_, i) => {
    const t = lex.tiers[i]!;
    let a = byTier.get(t);
    if (!a) byTier.set(t, (a = []));
    a.push(lex.display(i));
  });
  const out: string[] = header.map((h) => `# ${h}`);
  for (const t of [...byTier.keys()].sort((a, b) => a - b)) {
    out.push(`=${t}`);
    out.push(...byTier.get(t)!);
  }
  return out.join('\n') + '\n';
}

export type FetchText = (url: string) => Promise<string>;

export interface LoadOptions {
  lang?: string;
  /** Base URL of the lexicon assets. Default '/lex/'. */
  base?: string;
  /** Custom fetcher (tests, Node, service worker). Default: global fetch. */
  fetchText?: FetchText;
}

const cache = new Map<string, Promise<Lexicon>>();

/** Asset URL for a lexicon. */
export function lexiconUrl(length: number, lang = 'en', base = '/lex/'): string {
  return `${base}${lang}/${length}.txt`;
}

/** Lazy-load (and memoize) a lexicon asset. */
export function loadLexicon(length: number, opts: LoadOptions = {}): Promise<Lexicon> {
  const lang = opts.lang ?? 'en';
  const url = lexiconUrl(length, lang, opts.base);
  let p = cache.get(url);
  if (!p) {
    const fetchText = opts.fetchText ?? defaultFetchText;
    p = fetchText(url).then((t) => parseLexicon(t, { lang, length }));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

const defaultFetchText: FetchText = async (url) => {
  const f = (globalThis as unknown as { fetch?: (u: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }> }).fetch;
  if (!f) throw new Error('no fetch available; pass opts.fetchText');
  const res = await f(url);
  if (!res.ok) throw new Error(`failed to load ${url}: ${res.status}`);
  return res.text();
};

/** Normalise user input to a matching key (trim, lowercase, language folds like ё -> е). */
export function normalizeWord(s: string, lang = 'en'): string {
  return getLanguage(lang).normalize(s);
}

/** True if a (normalised) string consists only of the language's letters. */
export function isWordShape(s: string, lang = 'en'): boolean {
  return isKeyShape(s, lang);
}
