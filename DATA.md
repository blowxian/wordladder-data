# Data pipeline

`npm run data` = fetch → build → stats → daily (English); `npm run data:ru` = the same for Russian
(`fetch --lang=ru` → `build-ru.ts` → `stats --lang=ru` → `daily --lang=ru`). Fully reproducible: raw inputs are pinned by
SHA-256 (`tools/data/sources.ts`), every step is deterministic, and the outputs are committed.
Licenses: `data/LICENSES.md`.

| Step | Script | Output |
|---|---|---|
| fetch | `tools/data/fetch.ts` | `data/raw/` (gitignored): `enable1.txt`, `scowl-2020.12.07.tar.gz` (+ unpacked `final/`, `Copyright`, `README` only), `ldnoobw-en.txt`. Plain data files only; nothing downloaded is executed. |
| build (en) | `tools/data/build.ts` | `public/lex/en/{3,4,5,6,7}.txt`, `public/lex/en/manifest.json`, `data/blocklist-en.txt` |
| stats | `tools/data/stats.ts [--lang=xx]` | `data/stats/<lang>.json`, `data/stats/<lang>.csv` |
| daily | `tools/data/daily.ts [--lang=xx] [--force]` | `src/content/daily-<lang>.json` |

## Sources (exact)

- ENABLE: http://norvig.com/ngrams/enable1.txt (ENABLE2K word list, public domain). The canonical
  ENABLE docs (`r/enable/readme`) also ship inside the SCOWL tarball.
- SCOWL 2020.12.07: https://downloads.sourceforge.net/wordlist/scowl-2020.12.07.tar.gz
  (project: https://github.com/en-wl/wordlist, http://wordlist.aspell.net/).
- LDNOOBW `en`: https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/5faf2ba42d7b1c0977169ec3611df25a3c08eb13/en

## English lexicon rules

- **big** (validation) = ENABLE ∪ SCOWL `english/american/british/canadian-words` at size ≤ 70,
  letters a–z only, minus the blocklist. SCOWL words at size 80/95 are kept only if ENABLE has them.
- **tier** = lowest SCOWL size level that contains the word (10, 20, 35, 40, 50, 55, 60, 70, 80, 95);
  99 = in ENABLE only. **common** = tier ≤ 35 (SCOWL "small" size).
- Proper nouns, abbreviations, contractions are excluded: ENABLE is lowercase-only, only SCOWL
  `*-words` files are read (never `proper-names`, `abbreviations`, `upper`, `contractions`), and any
  entry with characters outside a–z is dropped.
- **Blocklist** = single-word LDNOOBW entries + `tools/data/blocklist-extra.txt` (slurs, crude words,
  inflections, hate symbols). Blocked words are removed from every list (never shown; typing one
  gives "not in our list"). Combined list: `data/blocklist-en.txt` (439 entries; 268 words removed).
- Asset format: see `src/engine/lexicon.ts` (newline text, `=tier` markers, `#` header).

## English numbers (2026-11-27 build)

| Length | big words | common | gzip asset | big: largest component | big: longest ladder | common: largest comp. | common: longest |
|---|---|---|---|---|---|---|---|
| 3 | 1,010 | 478 | 2.5 KB | 99.5% | 10 (oxy→qua) | 97.1% | 12 (egg→flu) |
| 4 | 3,969 | 1,874 | 10.6 KB | 97.7% | 17 (inch→unau) | 93.3% | 17 (amen→whoa) |
| 5 | 8,784 | 3,472 | 26.0 KB | 85.9% | 30 (iller→nylon) | 73.2% | 32 (aloud→rogue) |
| 6 | 15,490 | 5,338 | 50.0 KB | 55.6% | 41 (bassly→efface) | 37.1% | 31 (babied→steady) |
| 7 | 23,587 | 6,789 | 81.2 KB | 32.9% | 52 (atlases→cabaret) | 12.4% | 35 (cradles→sheaves) |

Mean shortest ladder in the largest component (exact all-pairs, big): 3.54 / 5.25 / 8.00 / 11.24 / 17.48
moves. Isolated words (no neighbours, big): 5 / 68 / 756 / 3,295 / 7,984. Full detail incl. histograms
and most-connected words: `data/stats/en.json`. "Longest ladder" = graph diameter, exact.

## Daily table

`src/content/daily-en.json`: tiers 3/4/5 letters, 731 days from 2026-11-28 (#1, launch day) to 2028-11-27, seed
`wordladder.games/en/daily/v1`. Filters: endpoints tier ≤ 20 (very common), not in
`daily-exclude-en.txt` or the family-safe list `family-exclude-en.txt` (see docs/ENGINE.md), a par ladder through common family-safe words, not obviously inflected (-s/-ed/-ing); an optimal ladder exists through common
(tier ≤ 35) words; par 3–5 (3L), 4–7 (4L), 4–8 (5L); no endpoint pair twice (either direction); an
endpoint word is not reused within 45 days; difficulty rises Monday → Sunday (7 score quantile
buckets). Launch week (days 0-6, Sat 2026-11-28 to Fri) follows `LAUNCH_RAMP` instead: easy, easy, easy,
medium, medium, hard, hard. Re-running treats the committed file as the base and replaces only rows that fail the
rules (a launch-week row outside its band, an endpoint added to an exclusion list since) with same-band puzzles
from the unused pool, so a list change never reshuffles the year. `--force` regenerates every row from the seed;
already-published days (≤ today UTC) are never rewritten.

## Russian (`npm run data:ru`, 2026-11-27 build)

Sources (pinned by SHA-256 in `tools/data/sources.ts`, saved to `data/raw/`; plain data files, nothing executed):

- **OpenCorpora** morphological dictionary, plain-text export `dict.opcorpora.txt.bz2` (CC BY-SA 3.0).
  opencorpora.org is offline (2026-11), so the pin is the Internet Archive capture of the official file:
  https://web.archive.org/web/20240423122601id_/https://www.opencorpora.org/files/export/dict/dict.opcorpora.txt.bz2
  (sha256 `e09b29b1…2bc1b3da`, 14.7 MB; 284 MB unpacked — stream-decompressed with the system `bunzip2`, never stored).
- **Hermit Dave FrequencyWords**, `content/2018/ru/ru_full.txt` @ commit `525f9b560de45753a5ea01069454e72e9aa541c6`
  (OpenSubtitles 2018 word-form counts; repo README: "MIT License for code, CC-by-sa-4.0 for content").
- Blocklist: hand-maintained `tools/data/blocklist-extra-ru.txt` (exact words + `root*` / `*root` / `*root*`
  patterns for the мат roots хуй/пизд/еб-/бляд/муд-/манд/залуп/дроч…, crude sexual and scatological words,
  ethnic/homophobic/ableist slurs, strong insults; `!word` exempts legitimate hits such as команда/икебана).
  LDNOOBW `ru` was reviewed and not used: it is mostly transliterated phrases and blocks ordinary words
  (бугор, другой, голый). Removed words are listed in `data/blocklist-ru.txt` (generated, 41 words).

Rules (`tools/data/build-ru.ts`):

- **big** = OpenCorpora `NOUN` lemmas (animate and inanimate) whose dictionary form is nominative singular,
  lowercase Cyrillic only (no hyphen/space/digit ⇒ no compounds), 3–7 letters, without the lexeme tags
  `Name Surn Patr Geox Orgn Trad Abbr Init Infr Slng Arch Erro Dist Pltm`, minus the blocklist. Homonymous
  lemmas (ёж animal/ёж tool) merge. Display forms keep ё as OpenCorpora writes it (ёлка, пёс, лёд); matching folds ё→е.
- **frequency** = sum of the OpenSubtitles counts of all the lemma's inflected forms. A form shared by
  several lexemes is split in proportion to each lexeme's unambiguous evidence (4 EM rounds over all POS,
  proper nouns as separate lexemes), and any single form contributes at most 3× the noun's most frequent
  unambiguous form — so посол does not inherit «после», пот «потом», знать the infinitive.
- **tier** = rank among all big nouns: ≤1,500 → 10, ≤4,500 → 20 ("very common", daily endpoints),
  ≤6,000 → 35 (**common**: puzzle endpoints and par ladders), then 40/50/55/60/70/80/95; never seen → 99.
- `tools/data/demote-ru.txt` (≈200 words) keeps subtitle artefacts (transliterated names/titles such as
  герр, форд, мисс, rare homographs such as айра, тута) and crude-but-not-obscene words (тёлка, харя, пук)
  valid but forces tier ≥ 60, so they never appear in puzzles or par ladders.
- `tools/data/daily-exclude-ru.txt`: common words that make poor daily endpoints (пиво, водка, морг, раз, мат…).
- `tools/data/family-exclude-ru.txt`: classroom/family-safe list (алкоголь, насилие, грубые слова), applied to dailies, unlimited and worksheets; words stay valid.

| Length | big words | common | gzip asset | big: largest comp. | big: longest ladder | common: largest comp. | common: longest |
|---|---|---|---|---|---|---|---|
| 3 | 533 | 251 | 1.8 KB | 96.6% | 19 (идо→эль) | 80.1% (201) | 12 (фут→шеф) |
| 4 | 1,873 | 821 | 6.5 KB | 81.2% | 22 (кнут→лайк) | 35.6% (292) | 19 (беда→шейх) |
| 5 | 3,953 | 1,467 | 14.9 KB | 41.1% | 34 (погиб→тепло) | 10.9% (160) | 17 (мамбо→тесто) |
| 6 | 5,753 | 1,610 | 24.3 KB | 4.3% | 26 | 0.4% (7) | 5 |
| 7 | 7,492 | 1,667 | 33.8 KB | 4.7% | 38 | 1.0% (16) | 7 |

Nominative nouns make a much sparser graph than English (which also has verbs, plurals, adjectives):
mean shortest ladder (big, largest component) 4.51 / 8.12 / 12.90 moves for 3/4/5 letters; isolated words
14 / 210 / 1,096 / 2,957 / 4,827. **Russian play lengths are 3, 4 and 5**; 6 and 7 are solver-only (the
6-letter common graph has no usable component). Detail: `data/stats/ru.json` (incl. `classics`).

Classic метаграммы, computed on our list (`data/stats/ru.json` → `classics`, tested in `tests/data-ru.test.ts`):

| Puzzle | Shortest (big list) | Through common words only |
|---|---|---|
| МУХА→СЛОН | 10: муха мура мара пара парк паёк саёк стек стен стон слон | none (11 with rarer words) |
| ДЕНЬ→НОЧЬ | 5: день сень сель соль ноль ночь | 10: день тень тент тест тост торт борт болт боль ноль ночь |
| ЛЕС→САД | 3: лес лёд лад сад | 3 (same) |
| КОЗА→ВОЛК | 4: коза поза пола полк волк | 4 (same) |
| ЛУЖА→МОРЕ | 6: лужа ложа кожа кора гора горе море | 6 (same) |
| ЗИМА→ЛЕТО | no ladder: зима has no one-letter noun neighbour | — |
| РЕКА→МОРЕ | 6: река дека дока дора гора горе море | 8: река рука рута рота нота нора гора горе море |
| НОЛЬ→ПЛЮС | 8: ноль боль бола пола пора пара парс паюс плюс | none (9 with rarer words) |
| МГЛА→ТЬМА | no ladder: мгла is in a 7-word component | — |
| СОН→ЯВЬ | 8: сон бон боа бра эра эрл ярл ярь явь | none |
| РУКА→НОГА | 3: рука руга нуга нога | 4: рука рута рота нота нога |
| КОТ→ПЁС | 4: кот пот пат пас пёс | 4 (same) |

Daily: `src/content/daily-ru.json`, same epoch (2026-11-28 = #1), 731 days, seed `wordladder.games/ru/daily/v1`,
same rules as English (endpoints tier ≤ 20, par ladder through common words, par 3–5 / 4–7 / 4–8, no pair twice,
45-day endpoint gap, Monday→Sunday difficulty); the 5-letter candidate pool is drawn 5× larger because only
~130 very common 5-letter nouns sit in the common component. Bands use Russian thresholds
(`BAND_THRESHOLDS_BY_LANG.ru` in `src/engine/puzzle.ts`, same 30th/70th-percentile calibration).

## Adding a language

The engine is alphabet-agnostic (`src/engine/language.ts`: alphabet + normalise, e.g. ё→е; display
forms kept). A language needs: a `LANGUAGES` entry, a builder writing `public/lex/<lang>/<n>.txt` +
`manifest.json` with the same schema (tiers mapped onto 10..99 so ≤ 35 = common), then
`tsx tools/data/stats.ts --lang=<lang>` and `tsx tools/data/daily.ts --lang=<lang>`
(optional `tools/data/daily-exclude-<lang>.txt`). Sources and licenses go in this file and
`data/LICENSES.md`.
