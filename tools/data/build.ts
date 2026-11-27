/**
 * Build English lexicon assets public/lex/en/{3..7}.txt + manifest.json from data/raw/.
 *
 * big    = (ENABLE ∪ SCOWL size<=70 english/american/british/canadian words), a-z only,
 *          minus blocklist (LDNOOBW en + tools/data/blocklist-extra.txt).
 * tier   = lowest SCOWL size level containing the word (10..95), 99 if ENABLE-only.
 * common = tier <= 35 (SCOWL "small" dictionary size).
 * Proper nouns / abbreviations / contractions never enter: ENABLE is lowercase-only and
 * only SCOWL *-words files are read (proper-names, abbreviations, upper, contractions skipped),
 * and anything with characters outside a-z (apostrophes, accents) is dropped.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { makeLexicon, serializeLexicon, COMMON_MAX_TIER, OBSCURE_TIER, type LexEntry } from '../../src/engine/lexicon';
import { RAW_DIR, SCOWL_CATEGORIES, SCOWL_DIR, SCOWL_LEVELS } from './sources';
import { ROOT } from './lib';
import { loadBlocklist } from './blocklist';

export const LENGTHS = [3, 4, 5, 6, 7];
/** SCOWL words above this level are only accepted when ENABLE also has them. */
const SCOWL_ADD_MAX = 70;
const WORD = /^[a-z]+$/;

import { lines } from './blocklist';

function main() {
  const enable = new Set(lines(resolve(ROOT, RAW_DIR, 'enable1.txt')).filter((w) => WORD.test(w)));
  const scowl = new Map<string, number>();
  for (const level of SCOWL_LEVELS) {
    for (const cat of SCOWL_CATEGORIES) {
      const p = resolve(ROOT, SCOWL_DIR, 'final', `${cat}.${level}`);
      if (!existsSync(p)) continue;
      for (const w of lines(p, 'latin1')) if (WORD.test(w) && !scowl.has(w)) scowl.set(w, level);
    }
  }
  const block = loadBlocklist();
  writeFileSync(
    resolve(ROOT, 'data/blocklist-en.txt'),
    '# Combined blocklist used by tools/data/build.ts (LDNOOBW en, CC BY 4.0 + tools/data/blocklist-extra.txt).\n' +
      [...block].sort().join('\n') +
      '\n',
  );
  const outDir = resolve(ROOT, 'public/lex/en');
  mkdirSync(outDir, { recursive: true });
  const manifest: Record<string, unknown> = {};
  const report: string[] = [];
  let blockedTotal = 0;
  for (const L of LENGTHS) {
    const entries: LexEntry[] = [];
    let blocked = 0;
    const consider = (w: string) => {
      if (w.length !== L) return;
      if (block.has(w)) {
        blocked++;
        return;
      }
      const tier = scowl.get(w) ?? OBSCURE_TIER;
      if (!enable.has(w) && tier > SCOWL_ADD_MAX) return;
      entries.push({ word: w, tier });
    };
    const all = new Set<string>([...enable, ...scowl.keys()]);
    for (const w of all) consider(w);
    blockedTotal += blocked;
    const lex = makeLexicon(entries, { lang: 'en', length: L });
    const text = serializeLexicon(lex, [
      `wordladder.games English ${L}-letter lexicon (${lex.words.length} words, ${lex.commonCount} common)`,
      'Sources: ENABLE (public domain) + SCOWL 2020.12.07 (c) Kevin Atkinson; blocklist LDNOOBW (CC BY 4.0). See /about/.',
      '=N lines mark the SCOWL size tier of the words below (10 most common ... 95 rare, 99 ENABLE-only).',
    ]);
    const file = `${L}.txt`;
    writeFileSync(resolve(outDir, file), text);
    const bytes = Buffer.byteLength(text);
    const gz = gzipSync(text, { level: 9 }).length;
    const tiers: Record<string, number> = {};
    for (const t of lex.tiers) tiers[t] = (tiers[t] ?? 0) + 1;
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
    report.push(`${L}: ${lex.words.length} words (${lex.commonCount} common, ${blocked} blocked) ${bytes} B, ${gz} B gz`);
  }
  writeFileSync(
    resolve(outDir, 'manifest.json'),
    JSON.stringify({ lang: 'en', version: 1, commonMaxTier: COMMON_MAX_TIER, lengths: manifest }, null, 2) + '\n',
  );
  console.log(report.join('\n'));
  console.log(`blocklist size ${block.size}, removed ${blockedTotal} words`);
}

main();
