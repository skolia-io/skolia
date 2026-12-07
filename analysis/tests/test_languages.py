import json
from pathlib import Path

from skolia_analysis import lang

LANGUAGES = Path(__file__).resolve().parents[2] / "languages.json"


def test_langs_are_the_manifests() -> None:
    assert list(lang.LANGS) == list(json.loads(LANGUAGES.read_text()))
