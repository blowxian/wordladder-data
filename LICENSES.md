# Data licenses

The English lexicon assets in `public/lex/en/` and the derived English files in `data/` are built from:

| Source | Version / pin | License | Use |
|---|---|---|---|
| **ENABLE** (Enhanced North American Benchmark LExicon), Alan Beale & M. Cooper | `enable1.txt` (ENABLE2K master WORD.LST), mirror http://norvig.com/ngrams/enable1.txt, sha256 `61ba1392…755697f` | **Public domain** ("placed in the Public Domain for anyone to use as they see fit") | validation words |
| **SCOWL** (Spell Checker Oriented Word Lists), Kevin Atkinson | 2020.12.07, https://downloads.sourceforge.net/wordlist/scowl-2020.12.07.tar.gz, sha256 `5587667c…23fb859cc` | Permissive MIT-like notice (below) | size levels → frequency tiers; extra words up to size 70 |
| **LDNOOBW** (List of Dirty, Naughty, Obscene, and Otherwise Bad Words), Shutterstock & contributors | `en` @ commit `5faf2ba42d7b1c0977169ec3611df25a3c08eb13` | **CC BY 4.0** | blocklist (words removed) |
| `tools/data/blocklist-extra.txt`, `tools/data/daily-exclude-en.txt` | this repo | same as this repo | hand-maintained blocklist / daily endpoint exclusions |

## SCOWL copyright notice (required)

```
Copyright 2000-2018 by Kevin Atkinson

Permission to use, copy, modify, distribute and sell these word
lists, the associated scripts, the output created from the scripts,
and its documentation for any purpose is hereby granted without fee,
provided that the above copyright notice appears in all copies and
that both that copyright notice and this permission notice appear in
supporting documentation. Kevin Atkinson makes no representations
about the suitability of this array for any purpose. It is provided
"as is" without express or implied warranty.
```

SCOWL is a collective work; its full `Copyright` file (credits for the Moby/MWords
public-domain lists, 12Dicts by Alan Beale, UK frequency classes by Brian Kelk, etc.)
is in the tarball at `scowl-2020.12.07/Copyright` and must be linked from `/about/`.

## LDNOOBW attribution (CC BY 4.0)

"List of Dirty, Naughty, Obscene, and Otherwise Bad Words" by Shutterstock and
contributors, https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words,
licensed CC BY 4.0. We use it only as a filter (single-word entries), combined with our
own list in `data/blocklist-en.txt`.

## Russian lists (`public/lex/ru/`, `data/stats/ru.*`, `src/content/daily-ru.json`, `data/blocklist-ru.txt`)

| Source | Version / pin | License | Use |
|---|---|---|---|
| **OpenCorpora** morphological dictionary (OpenCorpora project, opencorpora.org) | `dict.opcorpora.txt.bz2`, Internet Archive capture 2024-04-23 of the official export, sha256 `e09b29b1…2bc1b3da` | **CC BY-SA 3.0** | noun lemmas, grammatical tags, inflected forms |
| **FrequencyWords** by Hermit Dave (data from OpenSubtitles.org) | `content/2018/ru/ru_full.txt` @ `525f9b56`, sha256 `32dfd941…b69d511a30` | **CC BY-SA 4.0** (content; code MIT) | word-form frequencies → tiers |
| `tools/data/blocklist-extra-ru.txt`, `tools/data/demote-ru.txt`, `tools/data/daily-exclude-ru.txt` | this repo | same as this repo | blocklist / demotions / daily exclusions |

**The Russian word lists are adaptations of both sources and are therefore published under
CC BY-SA 4.0** (BY-SA 3.0 material may be adapted under a later BY-SA version). This applies to the
data files listed above, not to the site code. Anyone may reuse them under the same license with
attribution. The About page must carry the attribution and link the license.

Attribution text for `/about/` (Russian page; English version below it):

> Словарь русских существительных wordladder.games основан на словаре проекта
> [OpenCorpora](https://opencorpora.org/) (CC BY-SA 3.0) и частотном списке
> [FrequencyWords](https://github.com/hermitdave/FrequencyWords) Hermit Dave (данные OpenSubtitles.org,
> CC BY-SA 4.0). Наши списки слов распространяются по лицензии
> [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ru).

> The wordladder.games Russian noun lists are derived from the [OpenCorpora](https://opencorpora.org/)
> dictionary (CC BY-SA 3.0) and Hermit Dave's [FrequencyWords](https://github.com/hermitdave/FrequencyWords)
> (OpenSubtitles.org data, CC BY-SA 4.0), and are shared under
> [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: nouns only, filtered,
> ranked by frequency, offensive words removed.
