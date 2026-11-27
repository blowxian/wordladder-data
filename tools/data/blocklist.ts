import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RAW_DIR } from './sources';
import { ROOT } from './lib';

const WORD = /^[a-z]+$/;

export function lines(path: string, enc: BufferEncoding = 'utf8'): string[] {
  return readFileSync(path, enc)
    .split(/\r?\n/)
    .map((l) => l.trim());
}

/** LDNOOBW "en" (single a-z tokens only) + tools/data/blocklist-extra.txt. */
export function loadBlocklist(): Set<string> {
  const block = new Set<string>();
  for (const l of lines(resolve(ROOT, RAW_DIR, 'ldnoobw-en.txt'))) {
    const w = l.toLowerCase();
    if (WORD.test(w)) block.add(w); // multi-word phrases cannot appear in a single-word list
  }
  for (const l of lines(resolve(ROOT, 'tools/data/blocklist-extra.txt'))) {
    if (!l || l.startsWith('#')) continue;
    if (!WORD.test(l)) throw new Error(`blocklist-extra: bad entry ${l}`);
    block.add(l);
  }
  return block;
}


/** The combined blocklist as committed by the last build (data/blocklist-en.txt); no raw data needed. */
export function committedBlocklist(): Set<string> {
  return new Set(lines(resolve(ROOT, 'data/blocklist-en.txt')).filter((l) => l && !l.startsWith('#')));
}

/**
 * Russian blocklist rules from tools/data/blocklist-extra-ru.txt, matched on folded keys (ё -> е):
 *   word     exact word
 *   root*    prefix          *root    suffix          *root*   substring
 *   !word    allow: exempts a legitimate word that a pattern would catch (e.g. !команда vs *манд*)
 */
export interface RuBlocklist {
  exact: Set<string>;
  prefix: string[];
  suffix: string[];
  infix: string[];
  allow: Set<string>;
  /** true if the word must be removed; returns the matching rule with `rule()` */
  blocked(word: string): boolean;
  rule(word: string): string | null;
}

const CYR_WORD = /^[а-яё]+$/;
const foldRu = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

export function loadRuBlocklist(path = resolve(ROOT, 'tools/data/blocklist-extra-ru.txt')): RuBlocklist {
  const exact = new Set<string>();
  const prefix: string[] = [];
  const suffix: string[] = [];
  const infix: string[] = [];
  const allow = new Set<string>();
  for (const raw of lines(path)) {
    const l = raw.replace(/\s+#.*$/, '');
    if (!l || l.startsWith('#')) continue;
    const neg = l.startsWith('!');
    const body = foldRu(neg ? l.slice(1) : l);
    const core = body.replace(/^\*|\*$/g, '');
    if (!CYR_WORD.test(core)) throw new Error(`blocklist-extra-ru: bad entry ${raw}`);
    if (neg) allow.add(core);
    else if (body.startsWith('*') && body.endsWith('*')) infix.push(core);
    else if (body.endsWith('*')) prefix.push(core);
    else if (body.startsWith('*')) suffix.push(core);
    else exact.add(core);
  }
  const rule = (word: string): string | null => {
    const w = foldRu(word);
    if (allow.has(w)) return null;
    if (exact.has(w)) return w;
    for (const p of prefix) if (w.startsWith(p)) return `${p}*`;
    for (const s of suffix) if (w.endsWith(s)) return `*${s}`;
    for (const s of infix) if (w.includes(s)) return `*${s}*`;
    return null;
  };
  return { exact, prefix, suffix, infix, allow, rule, blocked: (w) => rule(w) !== null };
}
