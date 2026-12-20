import json
import re
from pathlib import Path

import pytest

from skolia_lexicon import search

CASES = Path(__file__).resolve().parents[2] / "lexicon-api" / "src" / "fold-cases.json"


@pytest.mark.parametrize(("text", "folded"), json.loads(CASES.read_text(encoding="utf-8")))
def test_fold(text: str, folded: str) -> None:
    assert search.fold(text) == folded


def test_keys_have_spellings_and_toneless_pinyin() -> None:
    assert search.keys("你好", None, [], [{"ipa": "", "pinyin": ["nǐ", "hǎo"]}]) == [
        "ni hao",
        "nihao",
        "你好",
    ]
    assert search.keys(
        "замок", "за́мок", [{"gloss": "lock", "tags": [], "canonical": "замо́к"}], []
    ) == ["замок"]


def test_search_window_is_the_workers() -> None:
    ports = (Path(__file__).resolve().parents[2] / "lexicon-api" / "src" / "ports.ts").read_text()
    window = re.search(r"export const SEARCH_WINDOW = ([\d_]+);", ports)
    assert window is not None
    assert int(window[1]) == search.SEARCH_WINDOW


def test_a_prefix_more_keys_start_with_than_a_search_reads_ranks_its_own() -> None:
    many = [search.Keyed(f"pr{i:04}", f"pl:pr{i:04}:NOUN", 0) for i in range(search.SEARCH_WINDOW)]
    common = [
        search.Keyed("przez", "pl:przez:ADP", 750),
        search.Keyed("przy", "pl:przy:ADP", 700),
        search.Keyed("praga", "pl:Praga:PROPN", 800),
    ]
    found = search.prefixes([*many, *common])
    assert {row.prefix for row in found} == {"p", "pr"}
    pr = [row for row in found if row.prefix == "pr"]
    assert [row.lemma_id for row in pr[:3]] == ["pl:przez:ADP", "pl:przy:ADP", "pl:pr0000:NOUN"]
    assert [row.rank for row in pr] == list(range(search.PREFIX_TOP))
    assert search.prefixes(common) == []
