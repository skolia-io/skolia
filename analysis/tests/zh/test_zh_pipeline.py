"""The Chinese analyzer on hand-built parser output: from ParsedSentence to the analysis
blob, with no Stanza model."""

# Chinese text ends its questions with a full-width question mark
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
from skolia_analysis.lang.zh import plugin as zh
from skolia_analysis.parsed import ParsedSentence, ParsedToken, ParsedWord, align
from skolia_analysis.plugin import Options
from skolia_analysis.schema import Blob

MODEL = "test-model"
# No spaces between words; 𠮷 is past the BMP
TEXT = "我买了三本书。你去𠮷野家吗？"
OPTIONS = Options(None)


def word(text: str, upos: Upos, feats: Feats, head: int | None, deprel: Deprel) -> ParsedWord:
    """Stanza's Chinese lemma is the word itself."""
    return ParsedWord(text, text, upos, None, feats, head, deprel)


def sentence(text: str, start: int, words: Sequence[ParsedWord]) -> ParsedSentence:
    spans = align(text, [w.text for w in words], start)
    return ParsedSentence(
        tuple(ParsedToken(w.text, s, e, (w,)) for w, (s, e) in zip(words, spans, strict=True))
    )


def parse(text: str = TEXT) -> list[ParsedSentence]:
    """As UD Chinese GSDSimp annotates them: the classifier 本 hangs off its number."""
    return [
        sentence(
            text,
            0,
            [
                word("我", "PRON", {"Person": "1"}, 1, "nsubj"),
                word("买", "VERB", {}, None, "root"),
                word("了", "AUX", {"Aspect": "Perf"}, 1, "aux"),
                word("三", "NUM", {"NumType": "Card"}, 5, "nummod"),
                word("本", "NOUN", {}, 3, "clf"),
                word("书", "NOUN", {}, 1, "obj"),
                word("。", "PUNCT", {}, 1, "punct"),
            ],
        ),
        sentence(
            text,
            7,
            [
                word("你", "PRON", {"Person": "2"}, 1, "nsubj"),
                word("去", "VERB", {}, None, "root"),
                word("𠮷野家", "PROPN", {}, 1, "obj"),
                word("吗", "PART", {}, 1, "discourse:sp"),
                word("？", "PUNCT", {}, 1, "punct"),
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
    return zh.analyzer(FakeParser(MODEL, []), OPTIONS, None).assemble(TEXT, parse())


def test_tokens_have_utf16_offsets_lemma_ids_and_readings() -> None:
    blob = assemble()
    first, second = blob["sentences"]
    assert [(t["text"], t["start"], t["end"]) for t in first["tokens"]] == [
        ("我", 0, 1),
        ("买", 1, 2),
        ("了", 2, 3),
        ("三", 3, 4),
        ("本", 4, 5),
        ("书", 5, 6),
        ("。", 6, 7),
    ]
    # 𠮷 is two UTF-16 units, so what follows it moves by one
    assert (second["start"], second["end"]) == (7, 15)
    assert [(t["text"], t["start"], t["end"]) for t in second["tokens"]] == [
        ("你", 7, 8),
        ("去", 8, 9),
        ("𠮷野家", 9, 13),
        ("吗", 13, 14),
        ("？", 14, 15),
    ]
    assert [t["lemma_id"] for t in first["tokens"]] == [
        "zh:我:PRON",
        "zh:买:VERB",
        "zh:了:AUX",
        "zh:三:NUM",
        "zh:本:NOUN",
        "zh:书:NOUN",
        None,
    ]
    ben = first["tokens"][4]
    assert (ben["head"], ben["deprel"]) == (3, "clf")
    assert second["tokens"][3]["deprel"] == "discourse:sp"
    for sent in blob["sentences"]:
        for token in sent["tokens"]:
            assert "candidates" not in token
            assert "parser" not in token
    assert blob["lang"] == "zh"
    assert blob["schema"] == SCHEMA


def test_blob_names_its_analyzer() -> None:
    assert assemble()["analyzer"] == f"zh/{zh.PLUGIN_VERSION}+{MODEL}"


def test_analyzer_parses_then_assembles() -> None:
    analyzer = zh.analyzer(FakeParser(MODEL, parse()), OPTIONS, None)
    blob: Blob = analyzer(TEXT)
    assert analyzer.name == blob["analyzer"]
    assert blob == assemble()


def test_analyzer_refuses_to_snap() -> None:
    with pytest.raises(ValueError, match="snap"):
        zh.analyzer(FakeParser(MODEL, parse()), Options("nearest"), None)


def test_ingest_pipeline_publishes_the_analyzer_s_name(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setitem(zh.MODELS, zh.DEFAULT_MODEL, lambda: FakeParser(MODEL, parse()))
    analyzer = cli.analyzer("zh", tmp_path)
    blob = analyzer(TEXT)
    assert blob["lang"] == "zh"
    assert versions(analyzer) == {
        "analyzer": blob["analyzer"],
        "analysis": analysis_name(SCHEMA, blob["analyzer"]),
    }
