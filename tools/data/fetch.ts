/**
 * Download raw word lists into data/raw/ (gitignored) and verify SHA-256.
 * Only plain data files are fetched; the SCOWL tarball is unpacked for its
 * final/ word lists + Copyright/README (nothing in it is executed).
 * usage: tsx tools/data/fetch.ts [--lang=en|ru]  (only that language's sources)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { RAW_DIR, SCOWL_DIR, SOURCES } from './sources';
import { ROOT } from './lib';

const raw = resolve(ROOT, RAW_DIR);
mkdirSync(raw, { recursive: true });

const LANG = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) ?? 'en';

for (const s of SOURCES.filter((x) => (x.lang ?? 'en') === LANG)) {
  const path = resolve(raw, s.file);
  if (!existsSync(path)) {
    console.log(`fetch ${s.url}`);
    const res = await fetch(s.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`${s.url}: HTTP ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const sha = createHash('sha256').update(readFileSync(path)).digest('hex');
  if (sha !== s.sha256) throw new Error(`${s.file}: sha256 ${sha} != expected ${s.sha256}`);
  console.log(`ok ${s.id} ${s.file} sha256=${sha.slice(0, 12)}…`);
}

const scowlDir = resolve(ROOT, SCOWL_DIR);
if (LANG === 'en' && !existsSync(resolve(scowlDir, 'final'))) {
  const dest = resolve(raw, 'scowl');
  mkdirSync(dest, { recursive: true });
  const base = 'scowl-2020.12.07';
  execFileSync('tar', ['xzf', resolve(raw, 'scowl-2020.12.07.tar.gz'), '-C', dest, `${base}/final`, `${base}/Copyright`, `${base}/README`]);
  console.log('unpacked SCOWL final/');
}
