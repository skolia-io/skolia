"""The keys the lexicon Worker searches an entry by. fold is lexicon-api/src/search.ts's,
which folds the query the same way; lexicon-api/src/fold-cases.json holds both to it."""

import math
import re
import unicodedata
from collections.abc import Iterable, Mapping, Sequence

from .schema import Pronunciation, Sense

LETTERS = {"ł": "l", "đ": "d", "ø": "o", "œ": "oe", "æ": "ae", "ß": "ss", "\u0131": "i"}
"""Letters NFKD doesn't take apart into a base letter and marks."""

_SPACE = re.compile(r"\s+")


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
