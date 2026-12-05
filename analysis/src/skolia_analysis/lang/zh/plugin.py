"""Chinese (Simplified) language plugin: Stanza segments and parses; the meanings and
readings come from Wiktionary.

Chinese doesn't inflect, so a word's lemma is the word, and there is no dictionary of
readings to check the parser against (no candidates, no snapping).
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from ...parsed import Parser
from ...parsers.stanza_parser import StanzaParser
from ...plugin import Options
from ..plain import PlainAnalyzer

LANG = "zh"
PLUGIN_VERSION = "0.1"
# Stanza's name for Simplified Chinese
STANZA_LANG = "zh-hans"

# Parser models, by name. Each loads on first use. Stanza's Simplified Chinese models are
# trained on UD Chinese GSDSimp. Scores: EVALUATION.md.
MODELS: dict[str, Callable[[], Parser]] = {
    # ELECTRA-large transformer: most accurate, about 5 times slower. A 20,000-character
    # text is about 11,850 words: in batches of 500 it peaks at 3.5 GiB instead of 9.9,
    # with the same output (EVALUATION.md)
    "stanza-accurate": lambda: StanzaParser(
        STANZA_LANG, "default_accurate", batch_words=500, mwt=False
    ),
    # character language model: fastest
    "stanza": lambda: StanzaParser(STANZA_LANG, "default", batch_words=1000, mwt=False),
}
DEFAULT_MODEL = "stanza-accurate"
DEFAULT_SNAP: str | None = None


def parser(model: str = DEFAULT_MODEL) -> Parser:
    return MODELS[model]()


def analyzer(parser: Parser, options: Options, data: Path | None) -> PlainAnalyzer:
    """Chinese uses nothing from data besides the lexicon, and has no candidate lookup:
    Options.candidates has no effect."""
    if options.snap is not None:
        raise ValueError(f"Chinese has no candidates to snap to (snap {options.snap!r})")
    return PlainAnalyzer(
        lang=LANG,
        version=PLUGIN_VERSION,
        parser=parser,
        expressions=options.expressions,
    )
