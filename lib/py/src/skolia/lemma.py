"""A lexicon entry's key, which the analysis gives each token and the lexicon each entry, so a
token finds its entry."""

from .ud import Upos

NO_LEMMA_ID: set[Upos] = {"PUNCT", "SYM"}

RUSSIAN = "ru"
YO_FOLDED = str.maketrans("ёЁ", "еЕ")  # noqa: RUF001 (Cyrillic)


def lemma_key(lang: str, lemma: str) -> str:
    """The lemma as lemma ids and the lexicon's lookups spell it. Russian print mostly
    leaves the dots off ё, and so do its treebank's lemmas, all but a few (всё), so its
    keys never have them: учёный is under ученый."""
    return lemma.translate(YO_FOLDED) if lang == RUSSIAN else lemma


def lemma_id(lang: str, lemma: str | None, upos: Upos) -> str | None:
    """{lang}:{lemma_key}:{upos}, e.g. pl:pies:NOUN; None for punctuation and symbols."""
    if not lemma or upos in NO_LEMMA_ID:
        return None
    return f"{lang}:{lemma_key(lang, lemma)}:{upos}"
