"""pkuseg word segmentation, spaCy's fork: https://github.com/explosion/spacy-pkuseg. Only the
words; Stanza tags and parses them."""

from __future__ import annotations

import os
from collections.abc import Sequence
from importlib.metadata import version
from pathlib import Path


class PkusegSegmenter:
    """model: one of pkuseg's models by name, e.g. spacy_ontonotes. It loads from
    PKUSEG_HOME/<model> when that is unpacked there (the image has it); otherwise pkuseg
    downloads it into PKUSEG_HOME (~/.pkuseg by default)."""

    def __init__(self, model: str) -> None:
        import spacy_pkuseg

        unpacked = Path(os.environ.get("PKUSEG_HOME", "~/.pkuseg")).expanduser() / model
        self._model = model
        self._seg = spacy_pkuseg.pkuseg(str(unpacked) if unpacked.is_dir() else model)

    @property
    def name(self) -> str:
        return f"spacy-pkuseg-{version('spacy-pkuseg')}:{self._model}"

    def __call__(self, sentences: Sequence[str]) -> list[list[str]]:
        return [[w for w in self._seg.cut(s) if not w.isspace()] for s in sentences]
