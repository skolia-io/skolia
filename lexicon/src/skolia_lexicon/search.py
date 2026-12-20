"""The keys the lexicon Worker searches an entry by. fold is lexicon-api/src/search.ts's,
which folds the query the same way; lexicon-api/src/fold-cases.json holds both to it."""

import math
import re
import unicodedata
from bisect import bisect_left
from collections.abc import Iterable, Mapping, Sequence
from typing import NamedTuple

from .schema import Pronunciation, Sense

LETTERS = {"ł": "l", "đ": "d", "ø": "o", "œ": "oe", "æ": "ae", "ß": "ss", "\u0131": "i"}
"""Letters NFKD doesn't take apart into a base letter and marks."""

_SPACE = re.compile(r"\s+")

SEARCH_WINDOW = 1000
"""How many keys a search reads in key order: lexicon-api/src/ports.ts's SEARCH_WINDOW, which
tests/test_search.py holds this to. A prefix more keys start with gets its own ranked list."""

PREFIX_TOP = 100
"""How many entries a prefix's list (prefixes) ranks."""

_PREFIX_END = "\U0010ffff"


class Keyed(NamedTuple):
    """A search_key row: a key and the entry it finds, with the lemma's frequency."""

    key: str
    lemma_id: str
    zipf: int


class Prefixed(NamedTuple):
    """A search_prefix row: an entry a prefix finds, at its rank among them."""

    prefix: str
    rank: int
    key: str
    lemma_id: str
    zipf: int


def fold(text: str) -> str:
    """Lowercase, without diacritics or stress marks, with runs of space as one: Żółć -> zolc,
    Straße -> strasse; Russian loses its stress marks and ё's diaeresis."""
    decomposed = unicodedata.normalize("NFKD", text.lower())
    kept = "".join(LETTERS.get(c, c) for c in decomposed if unicodedata.category(c) != "Mn")
    return _SPACE.sub(" ", kept).strip()


def zipf(frequencies: Mapping[str, float], lemma: str) -> int:
    """The lemma's frequency on wordfreq's Zipf scale (log10 of uses per billion words), times
    100: 0 for a word wordfreq hasn't seen."""
    frequency = frequencies.get(lemma.lower(), 0.0)
    return max(0, round(100 * (math.log10(frequency) + 9))) if frequency > 0 else 0


def keys(
    lemma: str,
    canonical: str | None,
    senses: Iterable[Sense],
    pronunciations: Sequence[Pronunciation],
) -> list[str]:
    """An entry's keys: its spellings, and each pinyin reading with and without spaces
    between its syllables (ni hao, nihao)."""
    spellings = [lemma, canonical or lemma, *(s["canonical"] for s in senses if "canonical" in s)]
    readings = [p["pinyin"] for p in pronunciations if "pinyin" in p]
    said = [
        joined for syllables in readings for joined in (" ".join(syllables), "".join(syllables))
    ]
    return sorted({key for key in map(fold, [*spellings, *said]) if key})


def prefixes(rows: Iterable[Keyed]) -> list[Prefixed]:
    """For each prefix more than SEARCH_WINDOW keys start with, the PREFIX_TOP entries a search
    ranks first among them, by its key closest to the prefix: names last, then the most
    frequent, then the shortest lemma."""
    ordered = sorted(rows)
    keys = [row.key for row in ordered]
    found: list[Prefixed] = []
    frontier = sorted({key[0] for key in keys if key})
    while frontier:
        prefix = frontier.pop()
        start, end = bisect_left(keys, prefix), bisect_left(keys, prefix + _PREFIX_END)
        if end - start <= SEARCH_WINDOW:
            continue
        best: dict[str, Keyed] = {}
        for row in ordered[start:end]:
            best.setdefault(row.lemma_id, row)
        ranked = sorted(best.values(), key=_rank)[:PREFIX_TOP]
        found += [
            Prefixed(prefix, i, row.key, row.lemma_id, row.zipf) for i, row in enumerate(ranked)
        ]
        frontier += sorted(
            {prefix + key[len(prefix)] for key in keys[start:end] if len(key) > len(prefix)}
        )
    return sorted(found)


def _rank(row: Keyed) -> tuple[int, int, int, str]:
    lemma, upos = row.lemma_id.split(":", 1)[1].rsplit(":", 1)
    return (1 if upos == "PROPN" else 0, -row.zipf, len(lemma), row.lemma_id)
