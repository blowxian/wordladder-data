/**
 * Classroom/family-safe word policy. Words on the list (tools/data/family-exclude-<lang>.txt, compiled to
 * src/content/family-<lang>.json) stay valid for typing and solving, but generated content avoids them:
 * puzzle endpoints (daily, unlimited, worksheets), generated par/answer ladders and hint words, whenever an
 * equally short clean alternative exists.
 */
import EN from '../content/family-en.json' with { type: 'json' };
import RU from '../content/family-ru.json' with { type: 'json' };
import type { WordGraph } from './graph';
import { getLanguage } from './language';
import { COMMON_MAX_TIER } from './lexicon';
import { bestShortestPath, distance, toWords } from './search';

const LISTS: Record<string, readonly string[]> = { en: EN, ru: RU };
const sets = new Map<string, Set<string>>();

/** Matching keys of the family-excluded words of a language (empty set for languages without a list). */
export function familySet(lang = 'en'): ReadonlySet<string> {
  let s = sets.get(lang);
  if (!s) sets.set(lang, (s = new Set(LISTS[lang] ?? [])));
  return s;
}

/** True when a word (any input form) is on the family exclusion list. */
export function isFamilyExcluded(word: string, lang = 'en'): boolean {
  return familySet(lang).has(getLanguage(lang).normalize(word));
}

const famMasks = new WeakMap<WordGraph, Uint8Array>();
/** Node mask: 1 = family-safe word (cached per graph). */
export function familyMask(g: WordGraph): Uint8Array {
  let m = famMasks.get(g);
  if (!m) {
    const set = familySet(g.lex.lang);
    m = new Uint8Array(g.n);
    for (let i = 0; i < g.n; i++) m[i] = set.has(g.word(i)) ? 0 : 1;
    famMasks.set(g, m);
  }
  return m;
}

const safeMasks = new WeakMap<WordGraph, Map<number, Uint8Array>>();
/** Node mask: 1 = tier <= maxTier AND family-safe (cached per graph + tier). */
export function safeMask(g: WordGraph, maxTier = COMMON_MAX_TIER): Uint8Array {
  let byTier = safeMasks.get(g);
  if (!byTier) safeMasks.set(g, (byTier = new Map()));
  let m = byTier.get(maxTier);
  if (!m) {
    const t = g.tierMask(maxTier);
    const f = familyMask(g);
    m = new Uint8Array(g.n);
    for (let i = 0; i < g.n; i++) m[i] = t[i]! & f[i]!;
    byTier.set(maxTier, m);
  }
  return m;
}

/** True when word id i is family-safe. */
export const isSafeId = (g: WordGraph, i: number) => familyMask(g)[i] === 1;

/**
 * The ladder to show as "the answer" for a generated puzzle: a shortest ladder through common, family-safe
 * words if one exists at par; else through any family-safe words at par; else the least obscure shortest
 * ladder. Display forms, endpoints included; null when the words are not linked.
 */
export function answerLadder(g: WordGraph, from: string, to: string): string[] | null {
  const a = g.id(from);
  const b = g.id(to);
  if (a < 0 || b < 0) return null;
  const par = distance(g, a, b);
  if (par < 0) return null;
  for (const mask of [safeMask(g), familyMask(g), null]) {
    const p = bestShortestPath(g, a, b, { mask });
    if (p && p.length - 1 === par) return toWords(g, p);
  }
  return null;
}
