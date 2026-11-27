import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseLexicon, type Lexicon } from '../../src/engine/lexicon';
import { WordGraph } from '../../src/engine/graph';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const LEX_DIR = resolve(ROOT, 'public/lex');

/** Load a built lexicon asset from disk (tools + tests). */
export function lexiconFromDisk(length: number, lang = 'en'): Lexicon {
  return parseLexicon(readFileSync(resolve(LEX_DIR, lang, `${length}.txt`), 'utf8'), { lang, length });
}

const graphs = new Map<string, WordGraph>();
export function graphFromDisk(length: number, lang = 'en'): WordGraph {
  const k = `${lang}/${length}`;
  let g = graphs.get(k);
  if (!g) graphs.set(k, (g = new WordGraph(lexiconFromDisk(length, lang))));
  return g;
}
