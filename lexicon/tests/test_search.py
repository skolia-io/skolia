import json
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
