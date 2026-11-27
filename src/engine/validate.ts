import { chars, wordLength } from './language';
import { isWordShape, normalizeWord, type Lexicon } from './lexicon';

export type MoveError =
  | 'empty'
  | 'invalid-chars'
  | 'wrong-length'
  | 'same-word'
  | 'too-many-changes'
  | 'not-a-word';

export type MoveResult =
  | { ok: true; word: string; changedAt: number }
  | { ok: false; word: string; reason: MoveError; changes?: number };

/** Letter positions (code points) where a and b differ, over the shorter length. */
export function diffPositions(a: string, b: string): number[] {
  const x = chars(a);
  const y = chars(b);
  const out: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) out.push(i);
  return out;
}

/**
 * Validate one move prev -> next. A valid move: same length, exactly one letter
 * differs, next is in the lexicon. Input is normalised with the lexicon's language
 * (trim, lowercase, ё -> е for Russian); `word` in the result is the display form.
 * Check order = the most useful message first.
 */
export function validateMove(lex: Lexicon, prev: string, next: string): MoveResult {
  const word = normalizeWord(next, lex.lang);
  const from = normalizeWord(prev, lex.lang);
  if (!word) return { ok: false, word, reason: 'empty' };
  if (!isWordShape(word, lex.lang)) return { ok: false, word, reason: 'invalid-chars' };
  if (wordLength(word) !== wordLength(from)) return { ok: false, word, reason: 'wrong-length' };
  if (word === from) return { ok: false, word, reason: 'same-word' };
  const d = diffPositions(from, word);
  if (d.length > 1) return { ok: false, word, reason: 'too-many-changes', changes: d.length };
  if (!lex.has(word)) return { ok: false, word, reason: 'not-a-word' };
  return { ok: true, word: lex.displayOf(word), changedAt: d[0]! };
}

export type InputHint =
  | 'empty'
  | 'typing' // shorter than the word length and still could become a valid move
  | 'invalid-chars'
  | 'too-long'
  | 'same-word'
  | 'too-many-changes'
  | 'not-a-word'
  | 'valid';

/**
 * Live hint while the player types (before submit). For partial input, reports
 * 'too-many-changes' as soon as the typed prefix already differs in 2+ places.
 */
export function inputHint(lex: Lexicon, prev: string, typed: string): InputHint {
  const t = normalizeWord(typed, lex.lang);
  const from = normalizeWord(prev, lex.lang);
  if (!t) return 'empty';
  if (!isWordShape(t, lex.lang)) return 'invalid-chars';
  const tl = wordLength(t);
  const fl = wordLength(from);
  if (tl > fl) return 'too-long';
  const changes = diffPositions(from, t).length;
  if (changes > 1) return 'too-many-changes';
  if (tl < fl) return 'typing';
  if (changes === 0) return 'same-word';
  return lex.has(t) ? 'valid' : 'not-a-word';
}

export type LadderCheck =
  | { ok: true; moves: number }
  | { ok: false; index: number; reason: MoveError | 'wrong-start' | 'wrong-end' | 'too-short' };

/** Validate a whole ladder (e.g. from a share link). Optionally check endpoints. */
export function validateLadder(
  lex: Lexicon,
  words: readonly string[],
  opts: { start?: string; target?: string } = {},
): LadderCheck {
  if (words.length < 2) return { ok: false, index: 0, reason: 'too-short' };
  const w = words.map((x) => normalizeWord(x, lex.lang));
  if (opts.start && w[0] !== normalizeWord(opts.start, lex.lang)) return { ok: false, index: 0, reason: 'wrong-start' };
  if (opts.target && w[w.length - 1] !== normalizeWord(opts.target, lex.lang))
    return { ok: false, index: w.length - 1, reason: 'wrong-end' };
  if (!lex.has(w[0]!)) return { ok: false, index: 0, reason: 'not-a-word' };
  for (let i = 1; i < w.length; i++) {
    const r = validateMove(lex, w[i - 1]!, w[i]!);
    if (!r.ok) return { ok: false, index: i, reason: r.reason };
  }
  return { ok: true, moves: w.length - 1 };
}
