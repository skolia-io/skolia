import argparse
import csv
import json
import sqlite3
import sys
import unicodedata
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict, cast

import structlog

from skolia.log import configure_logging
from skolia.ud import Upos

from ..schema import Pronunciation, Recording
from .zh import CHARACTER_UPOS

log = structlog.get_logger(module=__name__)

FIELDS = ("character", "reading")

type Reading = tuple[str, ...]


class FormAudio(TypedDict):
    pronunciations: list[Pronunciation]
    recordings: list[Recording]


@dataclass(frozen=True)
class Expected:
    character: str
    reading: str


@dataclass(frozen=True)
class Mismatch:
    character: str
    expected: str
    first: Mapping[Upos, Reading | None]


def read_table(path: Path) -> list[Expected]:
    with path.open(encoding="utf-8", newline="") as lines:
        rows = csv.DictReader(lines, delimiter="\t", quoting=csv.QUOTE_NONE)
        return [Expected(row["character"], row["reading"]) for row in rows]


def write_table(path: Path, expected: Iterable[Expected]) -> None:
    with path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(
            out, FIELDS, delimiter="\t", quoting=csv.QUOTE_NONE, lineterminator="\n"
        )
        writer.writeheader()
        writer.writerows({"character": e.character, "reading": e.reading} for e in expected)


def connect(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def version(db: sqlite3.Connection) -> str:
    (found,) = db.execute("SELECT value FROM meta WHERE key = 'version'").fetchone()
    return cast(str, found)


def readings(db: sqlite3.Connection, version: str, character: str) -> dict[Upos, list[Reading]]:
    rows = cast(
        Iterable[tuple[Upos, str]],
        db.execute(
            f"""
            SELECT upos, data FROM form_pronunciation
            WHERE form = ? AND version = ? AND upos IN ({", ".join("?" * len(CHARACTER_UPOS))})
            ORDER BY upos
            """,
            (character, version, *CHARACTER_UPOS),
        ),
    )
    return {
        upos: [
            tuple(unicodedata.normalize("NFC", s) for s in p.get("pinyin", []))
            for p in cast(FormAudio, json.loads(data))["pronunciations"]
        ]
        for upos, data in rows
    }


def mismatches(db: sqlite3.Connection, expected: Iterable[Expected]) -> list[Mismatch]:
    at = version(db)

    def mismatch(e: Expected) -> Mismatch | None:
        found = readings(db, at, e.character)
        first: dict[Upos, Reading | None] = {
            upos: said[0] if said else None for upos, said in found.items()
        }
        reading = (unicodedata.normalize("NFC", e.reading),)
        ok = bool(first) and all(f == reading for f in first.values())
        return None if ok else Mismatch(e.character, e.reading, first)

    return [m for e in expected if (m := mismatch(e)) is not None]


def check_main() -> None:
    parser = argparse.ArgumentParser(
        prog="skolia-check-zh-readings",
        description="Fail if a built Chinese lexicon doesn't give each character in the table "
        "its expected reading first, under every UPOS a character is filed under.",
    )
    parser.add_argument("lexicon", type=Path, help="the built zh.sqlite")
    parser.add_argument("table", type=Path, help="TSV of character and expected first reading")
    args = parser.parse_args()
    configure_logging()
    expected = read_table(args.table)
    db = connect(args.lexicon)
    found = mismatches(db, expected)
    db.close()
    for m in found:
        log.error(
            "unexpected first reading",
            character=m.character,
            expected=m.expected,
            first={upos: " ".join(r) if r is not None else None for upos, r in m.first.items()},
        )
    log.info("checked first readings", characters=len(expected), mismatches=len(found))
    if found:
        sys.exit(1)
