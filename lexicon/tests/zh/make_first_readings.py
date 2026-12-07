import argparse
import csv
import io
import re
import unicodedata
import zipfile
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

import structlog

from skolia.log import configure_logging
from skolia_lexicon.lang import zh, zh_readings

log = structlog.get_logger(module=__name__)

KHANYUPINLU = "kHanyuPinlu"
COUNTED = re.compile(r"(?P<reading>[^()]+)\((?P<count>\d+)\)")
# Where kHanyuPinlu's most counted reading is wrong for the character as a word of its own:
# Simplified writes the particle zhe as 着, not 著; the -zi suffix, 似的's shì, erhua's r
# and the toneless syllables of 认识 and 眼睛 sit inside words the analyser keeps whole (孩子,
# 似的, 哪儿, 认识); 呐's ne and 罢's ba are particles' readings, not the character's own.
CORRECTED: dict[str, str] = {
    "著": "zhù",
    "子": "zǐ",
    "似": "sì",
    "儿": "ér",
    "呐": "nà",
    "罢": "bà",
    "识": "shí",
    "睛": "jīng",
}


@dataclass(frozen=True)
class Counted:
    character: str
    counts: dict[str, int]

    @property
    def total(self) -> int:
        return sum(self.counts.values())


def read_pinlu(lines: Iterable[str]) -> list[Counted]:
    found: list[Counted] = []
    for row in csv.reader(lines, delimiter="\t", quoting=csv.QUOTE_NONE):
        match row:
            case [code_point, field, values] if field == KHANYUPINLU:
                counts = {
                    unicodedata.normalize("NFC", m["reading"]): int(m["count"])
                    for value in values.split(" ")
                    if (m := COUNTED.fullmatch(value)) is not None
                }
                found.append(Counted(chr(int(code_point.removeprefix("U+"), 16)), counts))
            case _:
                continue
    return found


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Write the most frequent ambiguous characters' expected first readings: "
        "kHanyuPinlu's most counted reading (or CORRECTED's), kept when the lexicon lacks it, "
        "so that the build's check fails on it."
    )
    parser.add_argument("unihan", type=Path, help="Unihan.zip")
    parser.add_argument("lexicon", type=Path, help="a built zh.sqlite")
    parser.add_argument("out", type=Path, help="the table, e.g. tests/zh/first_readings.tsv")
    parser.add_argument("--count", type=int, default=200)
    args = parser.parse_args()
    configure_logging()
    with zipfile.ZipFile(args.unihan) as archive, archive.open(zh.UNIHAN_READINGS) as raw:
        lines = list(io.TextIOWrapper(raw, encoding="utf-8", newline=""))
    customary = zh.read_unihan(lines)
    counted = sorted(read_pinlu(lines), key=lambda c: (-c.total, c.character))
    db = zh_readings.connect(args.lexicon)
    at = zh_readings.version(db)
    expected: list[zh_readings.Expected] = []
    missing = 0
    for c in counted:
        if len(expected) == args.count:
            break
        known = {r for said in zh_readings.readings(db, at, c.character).values() for r in said}
        if len(known) < 2:
            continue
        top = CORRECTED.get(c.character) or max(c.counts, key=lambda r: c.counts[r])
        if (top,) not in known:
            missing += 1
            log.warning("top reading not in lexicon", character=c.character, reading=top)
        if customary.get(c.character) != top:
            log.info(
                "kHanyuPinlu and kMandarin disagree",
                character=c.character,
                pinlu=top,
                mandarin=customary.get(c.character),
            )
        expected.append(zh_readings.Expected(c.character, top))
    db.close()
    zh_readings.write_table(args.out, expected)
    log.info("wrote first readings", out=str(args.out), characters=len(expected), missing=missing)


if __name__ == "__main__":
    main()
