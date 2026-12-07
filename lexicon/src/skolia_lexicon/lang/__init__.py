"""Each language's conversion of Kaikki's entries (lang/{lang}.py), and its words' valency
frames."""

from pathlib import Path
from typing import Literal, assert_never

from skolia.pl.valency import VALENCY_FILE, Valency

from ..entry import Frames, no_frames
from ..source import LexiconSource
from . import en, fr, pl, ru, zh

type Lang = Literal["en", "fr", "pl", "ru", "zh"]
LANGS: tuple[Lang, ...] = ("en", "fr", "pl", "ru", "zh")


class MissingData(Exception):
    """A language's source needs a file from its data directory, and there's none."""


def source(lang: Lang, data: Path | None = None) -> LexiconSource:
    """data: the language's data directory. Chinese needs it, for CC-CEDICT
    (zh.CEDICT_FILE) and Unihan (zh.UNIHAN_FILE)."""
    match lang:
        case "en":
            return en.Source()
        case "fr":
            return fr.Source()
        case "pl":
            return pl.Source()
        case "ru":
            return ru.Source()
        case "zh":
            if data is None:
                raise MissingData(
                    f"zh needs a data directory with {zh.CEDICT_FILE} and {zh.UNIHAN_FILE}"
                )
            return zh.Source(data / zh.CEDICT_FILE, data / zh.UNIHAN_FILE)
        case _:
            assert_never(lang)


def frames(lang: Lang, data: Path | None) -> Frames:
    """With data, the language's data directory, its valency lexicon's frames (Polish:
    Walenty's, VALENCY_FILE); the other languages have none."""
    match lang:
        case "en" | "fr" | "ru" | "zh":
            return no_frames
        case "pl":
            return Valency.load(data / VALENCY_FILE).frames if data is not None else no_frames
        case _:
            assert_never(lang)
