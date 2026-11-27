/** Raw data sources. Plain word-list files only; nothing downloaded is ever executed. */
export interface Source {
  id: string;
  url: string;
  file: string; // saved under data/raw/
  sha256: string;
  license: string;
  /** language the source belongs to (default 'en'); `fetch.ts --lang=xx` fetches only that language */
  lang?: string;
}

export const RAW_DIR = 'data/raw';

export const SOURCES: Source[] = [
  {
    id: 'enable',
    // Peter Norvig's mirror of ENABLE (enable1.txt, the 2000 "ENABLE2K" master WORD.LST).
    url: 'http://norvig.com/ngrams/enable1.txt',
    file: 'enable1.txt',
    sha256: '61ba1392a5b6199dd161fae7b483cd262fb8a88c0d49bd2c9ecb6753e755697f',
    license: 'Public domain (ENABLE, Alan Beale & M. Cooper)',
  },
  {
    id: 'scowl',
    url: 'https://downloads.sourceforge.net/wordlist/scowl-2020.12.07.tar.gz',
    file: 'scowl-2020.12.07.tar.gz',
    sha256: '5587667caa20c4891390c2d42dbb4d5c4c3f41bee77af1457ece3ba23fb859cc',
    license: 'SCOWL copyright Kevin Atkinson, permissive MIT-like (see data/LICENSES.md)',
  },
  {
    id: 'ldnoobw',
    url: 'https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/5faf2ba42d7b1c0977169ec3611df25a3c08eb13/en',
    file: 'ldnoobw-en.txt',
    sha256: 'af851ecef1d5f212caba17339b12ac39cc2fef7d78c74876f67237644fcee8bd',
    license: 'CC BY 4.0 (Shutterstock, LDNOOBW contributors)',
  },
  {
    id: 'opencorpora',
    lang: 'ru',
    // OpenCorpora morphological dictionary, plain-text export (opencorpora.org/?page=downloads).
    // opencorpora.org is offline (2026-11); pinned Internet Archive capture of the official file.
    url: 'https://web.archive.org/web/20240423122601id_/https://www.opencorpora.org/files/export/dict/dict.opcorpora.txt.bz2',
    file: 'dict.opcorpora.txt.bz2',
    sha256: 'e09b29b17864c50c805eb2650d9cb0d9b8b7cfe1c6b93bd28c5e252b3bc1b3da',
    license: 'CC BY-SA 3.0 (OpenCorpora project)',
  },
  {
    id: 'frequencywords-ru',
    lang: 'ru',
    // Hermit Dave FrequencyWords, 2018 OpenSubtitles word-form counts for Russian.
    url: 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/ru/ru_full.txt',
    file: 'frequencywords-ru-2018-full.txt',
    sha256: '32dfd94138aea2667ec455dcc8512029e39bd4b8ea70b09410d569b69d511a30',
    license: 'CC BY-SA 4.0 content (Hermit Dave; data from OpenSubtitles.org)',
  },
];

export const OPENCORPORA_FILE = 'dict.opcorpora.txt.bz2';
export const FREQ_RU_FILE = 'frequencywords-ru-2018-full.txt';

export const SCOWL_DIR = `${RAW_DIR}/scowl/scowl-2020.12.07`;
/** SCOWL size levels used as frequency-ish tiers (smaller = more common). */
export const SCOWL_LEVELS = [10, 20, 35, 40, 50, 55, 60, 70, 80, 95] as const;
/** Spelling categories merged from SCOWL (lowercase word lists only, no proper names/abbreviations/upper). */
export const SCOWL_CATEGORIES = ['english-words', 'american-words', 'british-words', 'canadian-words'] as const;
