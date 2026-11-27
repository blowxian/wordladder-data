/**
 * Language specs. The engine never assumes a-z: every lexicon belongs to a language
 * with its own alphabet and normalisation. Words are compared by their *matching key*
 * (normalised form, e.g. Russian ё -> е) while the *display form* (with ё) is kept for output.
 * Letters are Unicode code points (use `chars()`, never `str[i]` / `.length` on words).
 */
export interface LanguageSpec {
  code: string;
  name: string;
  /** letters allowed in matching keys (code points) */
  alphabet: string;
  /** letters allowed in display forms (superset of alphabet) */
  displayAlphabet: string;
  /** input/display form -> matching key (trim, lowercase, language folds) */
  normalize(s: string): string;
}

const lower = (s: string) => s.trim().normalize('NFC').toLowerCase();

export const LANGUAGES: Record<string, LanguageSpec> = {
  en: {
    code: 'en',
    name: 'English',
    alphabet: 'abcdefghijklmnopqrstuvwxyz',
    displayAlphabet: 'abcdefghijklmnopqrstuvwxyz',
    normalize: lower,
  },
  ru: {
    code: 'ru',
    name: 'Русский',
    // 32 matching letters (ё folded into е); display keeps all 33.
    alphabet: 'абвгдежзийклмнопрстуфхцчшщъыьэюя',
    displayAlphabet: 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
    normalize: (s) => lower(s).replace(/ё/g, 'е'),
  },
};

export function registerLanguage(spec: LanguageSpec): void {
  LANGUAGES[spec.code] = spec;
}

export function getLanguage(code: string): LanguageSpec {
  const l = LANGUAGES[code];
  if (!l) throw new Error(`unknown language ${code}`);
  return l;
}

/** Code points of a string. */
export function chars(s: string): string[] {
  return Array.from(s);
}

/** Length in code points. */
export function wordLength(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

const setCache = new Map<string, Set<string>>();
function letterSet(alpha: string): Set<string> {
  let s = setCache.get(alpha);
  if (!s) setCache.set(alpha, (s = new Set(chars(alpha))));
  return s;
}

/** True if every code point of `key` is in the language's matching alphabet. */
export function isKeyShape(key: string, lang = 'en'): boolean {
  if (!key) return false;
  const set = letterSet(getLanguage(lang).alphabet);
  for (const c of key) if (!set.has(c)) return false;
  return true;
}

/** Normalise, then drop every code point that is not a matching letter of the language. */
export function toKey(s: string, lang = 'en'): string {
  const l = getLanguage(lang);
  const set = letterSet(l.alphabet);
  s = l.normalize(s);
  let out = '';
  for (const c of s) if (set.has(c)) out += c;
  return out;
}
