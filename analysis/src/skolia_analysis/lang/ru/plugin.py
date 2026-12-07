"""Russian language plugin: COMBO parses; the forms and meanings come from Wiktionary.

There is no dictionary of readings to check the parser against yet (no candidates, no
snapping): the parser's reading is the token's.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from ...parsed import Parser
from ...parsers.combo_parser import ComboParser
from ...parsers.stanza_parser import StanzaParser
from ...plugin import Options
from ..plain import PlainAnalyzer

LANG = "ru"
PLUGIN_VERSION = "0.1"

# Stanza's models know det in quotation marks as a relation of its own, from the SynTagRus
# release they were trained on
DEPRELS = {'"det"': "det"}

# Parser models, by name. Each loads on first use. All are trained on UD Russian SynTagRus.
# Scores: EVALUATION.md.
MODELS: dict[str, Callable[[], Parser]] = {
    # XLM-RoBERTa tagger + parser from IPI PAN, on SynTagRus as of UD 2.17: most accurate
    "combo": lambda: ComboParser("clarin-pl/combo-nlp-xlm-roberta-base-russian-syntagrus-ud2.17"),
    # Stanza with the RuBERT transformer. In batches of 1000 words, a 20,000-character text
    # peaks at 2.7 GiB instead of 7.6 (EVALUATION.md)
    "stanza-accurate": lambda: StanzaParser(
        LANG, "default_accurate", batch_words=1000, mwt=False, deprels=DEPRELS
    ),
    # Stanza with a character language model: fastest, least accurate
    "stanza": lambda: StanzaParser(LANG, "default", batch_words=1000, mwt=False, deprels=DEPRELS),
}
DEFAULT_MODEL = "combo"
DEFAULT_SNAP: str | None = None


def parser(model: str = DEFAULT_MODEL) -> Parser:
    return MODELS[model]()


def analyzer(parser: Parser, options: Options, data: Path | None) -> PlainAnalyzer:
    """Russian uses nothing from data besides the lexicon, and has no candidate lookup:
    Options.candidates has no effect."""
    if options.snap is not None:
        raise ValueError(f"Russian has no candidates to snap to (snap {options.snap!r})")
    return PlainAnalyzer(
        lang=LANG, version=PLUGIN_VERSION, parser=parser, expressions=options.expressions
    )
