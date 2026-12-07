import json
from pathlib import Path

from skolia_analysis import lang

LANGUAGES = Path(__file__).resolve().parents[2] / "languages.json"


def test_every_language_has_a_plugin() -> None:
    """A plugin can come before its language's lexicon and image, so there may be more."""
    assert set(json.loads(LANGUAGES.read_text())) <= set(lang.LANGS)
