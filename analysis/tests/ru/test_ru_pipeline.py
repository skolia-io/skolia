"""The Russian analyzer on hand-built parser output: from ParsedSentence to the analysis
blob, with no Stanza model."""

# Cyrillic capitals that look like Latin ones
# ruff: noqa: RUF001

from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import pytest

from skolia.ud import Deprel, Feats, Upos
from skolia_analysis.blob import SCHEMA
from skolia_analysis.ingest import cli
from skolia_analysis.ingest.schema import analysis_name
from skolia_analysis.ingest.worker import versions
from skolia_analysis.lang.ru import plugin as ru
from skolia_analysis.parsed import ParsedSentence, ParsedToken, ParsedWord, align
from skolia_analysis.plugin import Options
from skolia_analysis.schema import Blob

MODEL = "test-model"
TEXT = "Он выпил чаю. К сожалению, я сам этого не знал."
OPTIONS = Options(None)


def word(
    text: str, lemma: str, upos: Upos, feats: Feats, head: int | None, deprel: Deprel
) -> ParsedWord:
    return ParsedWord(text, lemma, upos, None, feats, head, deprel)


def sentence(text: str, start: int, words: Sequence[ParsedWord]) -> ParsedSentence:
    spans = align(text, [w.text for w in words], start)
    return ParsedSentence(
        tuple(ParsedToken(w.text, s, e, (w,)) for w, (s, e) in zip(words, spans, strict=True))
    )


def parse(text: str = TEXT) -> list[ParsedSentence]:
    """As UD Russian SynTagRus annotates them."""
    return [
        sentence(
            text,
            0,
            [
                word(
                    "Он",
                    "он",
                    "PRON",
                    {
                        "Case": "Nom",
                        "Gender": "Masc",
                        "Number": "Sing",
                        "Person": "3",
                        "PronType": "Prs",
                    },
                    1,
                    "nsubj",
                ),
                word(
                    "выпил",
                    "выпить",
                    "VERB",
                    {
                        "Aspect": "Perf",
                        "Gender": "Masc",
                        "Mood": "Ind",
                        "Number": "Sing",
                        "Tense": "Past",
                        "VerbForm": "Fin",
                        "Voice": "Act",
                    },
                    None,
                    "root",
                ),
                word(
                    "чаю",
                    "чай",
                    "NOUN",
                    {"Animacy": "Inan", "Case": "Par", "Gender": "Masc", "Number": "Sing"},
                    1,
                    "obj",
                ),
                word(".", ".", "PUNCT", {}, 1, "punct"),
            ],
        ),
        sentence(
            text,
            14,
            [
                word("К", "к", "ADP", {}, 1, "case"),
                word(
                    "сожалению",
                    "сожаление",
                    "NOUN",
                    {"Animacy": "Inan", "Case": "Dat", "Gender": "Neut", "Number": "Sing"},
                    7,
                    "parataxis:discourse",
                ),
                word(",", ",", "PUNCT", {}, 1, "punct"),
                word(
                    "я",
                    "я",
                    "PRON",
                    {"Case": "Nom", "Number": "Sing", "Person": "1", "PronType": "Prs"},
                    7,
                    "nsubj",
                ),
                word(
                    "сам",
                    "сам",
                    "DET",
                    {"Case": "Nom", "Gender": "Masc", "Number": "Sing", "PronType": "Emp"},
                    7,
                    "obl:float",
                ),
                word(
                    "этого",
                    "это",
                    "PRON",
                    {
                        "Animacy": "Inan",
                        "Case": "Gen",
                        "Gender": "Neut",
                        "Number": "Sing",
                        "PronType": "Dem",
                    },
                    7,
                    "obj",
                ),
                word("не", "не", "PART", {"Polarity": "Neg"}, 7, "advmod"),
                word(
                    "знал",
                    "знать",
                    "VERB",
                    {
                        "Aspect": "Imp",
                        "Gender": "Masc",
                        "Mood": "Ind",
                        "Number": "Sing",
                        "Tense": "Past",
                        "VerbForm": "Fin",
                        "Voice": "Act",
                    },
                    None,
                    "root",
                ),
                word(".", ".", "PUNCT", {}, 7, "punct"),
            ],
        ),
    ]


@dataclass(frozen=True)
class FakeParser:
    """Stands in for Stanza: the parser isn't what's under test."""

    name: str
    sentences: list[ParsedSentence]

    def __call__(self, text: str) -> list[ParsedSentence]:
        return self.sentences


def assemble() -> Blob:
    return ru.analyzer(FakeParser(MODEL, []), OPTIONS, None).assemble(TEXT, parse())


def test_tokens_have_offsets_lemma_ids_and_readings() -> None:
    blob = assemble()
    first, second = blob["sentences"]
    assert [(t["text"], t["start"], t["end"]) for t in first["tokens"]] == [
        ("Он", 0, 2),
        ("выпил", 3, 8),
        ("чаю", 9, 12),
        (".", 12, 13),
    ]
    assert (second["start"], second["end"]) == (14, 47)
    assert [t["lemma_id"] for t in first["tokens"]] == [
        "ru:он:PRON",
        "ru:выпить:VERB",
        "ru:чай:NOUN",
        None,
    ]
    assert first["tokens"][2]["feats"].get("Case") == "Par"
    regret, own = second["tokens"][1], second["tokens"][4]
    assert (regret["head"], regret["deprel"]) == (7, "parataxis:discourse")
    assert (own["head"], own["deprel"]) == (7, "obl:float")
    for sent in blob["sentences"]:
        for token in sent["tokens"]:
            assert "candidates" not in token
            assert "parser" not in token
    assert blob["lang"] == "ru"
    assert blob["schema"] == SCHEMA


def test_blob_names_its_analyzer() -> None:
    assert assemble()["analyzer"] == f"ru/{ru.PLUGIN_VERSION}+{MODEL}"


def test_analyzer_parses_then_assembles() -> None:
    analyzer = ru.analyzer(FakeParser(MODEL, parse()), OPTIONS, None)
    blob: Blob = analyzer(TEXT)
    assert analyzer.name == blob["analyzer"]
    assert blob == assemble()


def test_analyzer_refuses_to_snap() -> None:
    with pytest.raises(ValueError, match="snap"):
        ru.analyzer(FakeParser(MODEL, parse()), Options("nearest"), None)


def test_ingest_pipeline_publishes_the_analyzer_s_name(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setitem(ru.MODELS, ru.DEFAULT_MODEL, lambda: FakeParser(MODEL, parse()))
    analyzer = cli.analyzer("ru", tmp_path)
    blob = analyzer(TEXT)
    assert blob["lang"] == "ru"
    assert versions(analyzer) == {
        "analyzer": blob["analyzer"],
        "analysis": analysis_name(SCHEMA, blob["analyzer"]),
    }
