# wordladder-data

The word lists, graph statistics and reproducible pipeline behind [wordladder.games](https://wordladder.games/), a free word ladder game, solver and worksheet generator.

- `public/lex/<lang>/<n>.txt`: English and Russian word lists by length, with a frequency tier per word (see `DATA.md` for the format).
- `data/stats/<lang>.json` and `.csv`: connectivity, longest shortest ladders, mean ladder length and other graph statistics shown on <https://wordladder.games/data/>.
- `tools/data/`: the pipeline. Sources are pinned by SHA-256.

```bash
npm install
npm run data      # English: fetch, build, stats
npm run data:ru   # Russian
```

Running the pipeline reproduces the committed files byte for byte.

Daily puzzles are not included.

Licences are in `LICENSES.md`. The Russian lists are derived from OpenCorpora and FrequencyWords and are published under CC BY-SA 4.0. The English lists derive from public-domain and permissively licensed sources. The statistics are CC BY 4.0. Published by ASTRAFLARE LIMITED.
