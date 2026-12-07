"""Simplified Chinese lexicon: Kaikki's Chinese entries, filed under their simplified
spellings.

Wiktionary keeps a word's definitions and readings on its traditional page (學習), which
lists the simplified spelling among its forms; the simplified page (学习) is a soft
redirect with no meaning of its own. The redirects are often wrong (还 points at 塢 and
浮, not 還) or point at more than one page (学 at 學 and 孛), and a character such as 后
is a word of its own (queen) as well as the simplified spelling of 後 (behind). So
redirects aren't followed. Instead, a traditional entry is filed under each simplified
spelling CC-CEDICT pairs it with, and those its own forms give; and an entry under its own
word when that is a simplified spelling too. 后 then has its own senses and 後's.

Wiktionary gives a character's readings in its etymologies' order, roughly historical (的:
dì, dí, de); Unihan's kMandarin gives the most customary one (de), which goes first.

Chinese doesn't inflect, so there are no paradigms. Only Mandarin's senses and mainland
Standard Chinese readings are kept: the analyser reads Mandarin as the mainland writes it.
"""

import csv
import hashlib
import io
import unicodedata
import zipfile
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

import structlog

from skolia.ud import Upos

from .. import kaikki
from .. import senses as kaikki_senses
from ..kaikki import KaikkiEntry, KaikkiSense, KaikkiSound
from ..pronunciation import merge, merge_recordings
from ..schema import Paradigm, Pronunciation, Recording, Sense
from ..source import Converted, Pronounced
from . import pinyin as syllables

log = structlog.get_logger(module=__name__)

ATTRIBUTION = (
    "Meanings and pronunciations from Wiktionary (https://en.wiktionary.org) via "
    "kaikki.org, CC BY-SA 4.0; "
    "simplified and traditional spellings from CC-CEDICT (https://cc-cedict.org), "
    "CC BY-SA 4.0; "
    "the most customary reading of a character from Unicode's Unihan database "
    "(https://www.unicode.org/reports/tr38/), Unicode License v3"
)

CEDICT_FILE = "cedict_ts.u8"
"""CC-CEDICT, as MDBG publishes it, in the language's data directory."""
UNIHAN_FILE = "Unihan.zip"
"""Unicode's Unihan database, as the UCD publishes it, in the language's data directory."""
UNIHAN_READINGS = "Unihan_Readings.txt"
KMANDARIN = "kMandarin"

# Every UPOS the analyser gives a single character, in UD Chinese GSDSimp's conventions
# (了 AUX, 的 PART or SCONJ, 个 NOUN, 很 ADV, 在 ADP or VERB, 和 CCONJ, 这 DET). Wiktionary
# gives a character's senses no part of speech, so a character is filed under each.
CHARACTER_UPOS: tuple[Upos, ...] = (
    "NOUN",
    "VERB",
    "ADJ",
    "ADV",
    "ADP",
    "AUX",
    "PART",
    "PRON",
    "DET",
    "NUM",
    "CCONJ",
    "SCONJ",
)

# Kaikki part of speech -> the UPOS the analyser may give the word, after GSDSimp: a
# classifier is a NOUN, an adjective as a predicate (很漂亮) a VERB, a modal verb (可以)
# AUX, a linking adverb (而且) SCONJ, a demonstrative (这些) DET. Left out: soft
# redirects, phrases, proverbs, affixes, symbols and punctuation.
KAIKKI_POS: Mapping[str, tuple[Upos, ...]] = {
    "character": CHARACTER_UPOS,
    "noun": ("NOUN",),
    "classifier": ("NOUN",),
    "name": ("PROPN",),
    "verb": ("VERB", "AUX"),
    "adj": ("ADJ", "VERB"),
    "adv": ("ADV", "SCONJ"),
    "pron": ("PRON", "DET"),
    "det": ("DET",),
    "num": ("NUM",),
    "prep": ("ADP",),
    "postp": ("ADP",),
    "conj": ("CCONJ", "SCONJ"),
    "particle": ("PART",),
    "intj": ("INTJ",),
}

TRADITIONAL = "Traditional-Chinese"
SIMPLIFIED_FORM_TAGS = ["Simplified-Chinese"]
"""A form with exactly these tags is the entry's simplified spelling. Not one also tagged
alternative: that's another word's."""

MANDARIN = "Mandarin"
# Sense tags for a Chinese variety other than Mandarin, or a place where one is spoken; a
# sense tagged with one is kept only if it's tagged Mandarin as well (的 is tagged Jin,
# Mandarin and Xiang). Classical Chinese counts as one.
OTHER_VARIETIES = frozenset(
    {
        "Cantonese",
        "Hokkien",
        "Min",
        "Min-Nan",
        "Min-Bei",
        "Min-Dong",
        "Coastal-Min",
        "Puxian-Min",
        "Leizhou-Min",
        "Longyan-Min",
        "Hakka",
        "Wu",
        "Shanghainese",
        "Teochew",
        "Xiang",
        "Jin",
        "Gan",
        "Pinghua",
        "Hainanese",
        "Taishanese",
        "Taiwanese-Hokkien",
        "Zhangzhou-Hokkien",
        "Jinjiang-Hokkien",
        "Penang-Hokkien",
        "Yilan-Hokkien",
        "Penghu-Hokkien",
        "Sanxia-Hokkien",
        "Taichung-Hokkien",
        "Lukang-Hokkien",
        "Hsinchu-Hokkien",
        "Kaohsiung-Hokkien",
        "Philippine",
        "Xiamen",
        "Quanzhou",
        "Zhangzhou",
        "Jinjiang",
        "Tong'an",
        "Hui'an",
        "Zhao'an",
        "Changtai",
        "Fuzhou",
        "Chaozhou",
        "Jieyang",
        "Raoping",
        "Guangzhou",
        "Dongguan",
        "Zhongshan",
        "Yangjiang",
        "Nanning",
        "Huizhou",
        "Sixian",
        "Hailu",
        "Dabu",
        "Meixian",
        "Changting",
        "Yudu",
        "Lichuan",
        "Loudi",
        "Changsha",
        "Nanchang",
        "Jinhua",
        "Danyang",
        "Xinzhou",
        "Taiyuan",
        "Waxiang",
        "Wanrong",
        "Shexian",
        "Medan",
        "Penang",
        "Classical",
        "Classical-Chinese",
    }
)
# Tags for a sense or reading of one region's Mandarin, not the standard language
DIALECTS = frozenset(
    {
        "dialectal",
        "Beijing",
        "Tianjin",
        "Harbin",
        "Northeastern",
        "Northeastern-Mandarin",
        "Northern-Mandarin",
        "Jilu-Mandarin",
        "Jianghuai-Mandarin",
        "Southwestern-Mandarin",
        "Sichuanese",
        "Sichuan",
        "Chengdu",
        "Xi'an",
        "Wuhan",
        "Nanjing",
        "Yangzhou",
        "Xuzhou",
        "Nantong",
        "Liuzhou",
        "Guilin",
        "Guiyang",
        "Yunnan",
        "Shandong",
        "Jinan",
        "Muping",
        "Luoyang",
        "Yinchuan",
        "Xining",
        "Ürümqi",
        "Dungan",
    }
)

VARIETY_TAGS = OTHER_VARIETIES | {MANDARIN}
"""Taken off a sense that's kept: it's Mandarin's."""

# A reading's tags: Standard Chinese, as on the mainland, and not a variant
PINYIN, IPA = "Pinyin", "Sinological-IPA"
STANDARD = frozenset({MANDARIN, "Standard-Chinese"})
MAINLAND, TAIWAN, VARIANT = "Mainland-China", "Taiwan", "variant"
STANDARD_ON_MAINLAND = frozenset({MAINLAND, "standard"})
"""With these, a reading tagged variant is Taiwan's variant and the mainland's standard:
piàoliang, "Standard in Mainland, variant in Taiwan"."""
NOT_STANDARD_READING = DIALECTS | {
    VARIANT,
    "alternative",
    "Erhua",
    "phonetic",
    "toneless-final-syllable-variant",
    "dated",
    "obsolete",
    "nonstandard",
    "rare",
    "contraction",
    "Singapore",
    "Malaysia",
}
# Words in a reading's untagged labels that make it not the standard one: "literary
# variant", "common misreading", "dated in Mainland", "colloquial in Singapore"
NOT_STANDARD_LABELS = (
    "variant",
    "misreading",
    "dialect",
    "dated",
    "obsolete",
    "proscribed",
    "nonstandard",
    "former",
    "rare",
    "Taiwan",
    "Singapore",
    "xiangsheng",
    "shangkouzi",
)

NOT_STANDARD_RECORDING = OTHER_VARIETIES | NOT_STANDARD_READING | {TAIWAN}

# Wiktionary's own Mandarin recordings are named for their pinyin: zh-xué.ogg
RECORDING_PREFIX, RECORDING_SUFFIX = "zh-", ".ogg"
PINYIN_SEPARATORS = str.maketrans("", "", " -'’")  # noqa: RUF001 (both apostrophes)


@dataclass(frozen=True)
class Spellings:
    """CC-CEDICT's pairs of a word's traditional and simplified spellings."""

    simplified: Mapping[str, frozenset[str]]
    """By traditional spelling, its simplified ones: 學 -> 学; 乾 -> 干, 乾; 后 -> 后."""
    traditional_only: frozenset[str]
    """Characters only traditional spellings use: 學, 後. A word with one isn't
    simplified."""


def read_cedict(lines: Iterable[str]) -> Spellings:
    """CC-CEDICT's lines: TRADITIONAL SIMPLIFIED [pin1 yin1] /gloss/gloss/; # comments."""
    simplified: defaultdict[str, set[str]] = defaultdict(set)
    simplified_chars: set[str] = set()
    for line in lines:
        if line.startswith("#"):
            continue
        match line.split(" ", 2):
            case [traditional, simple, rest] if rest.startswith("["):
                simplified[traditional].add(simple)
                simplified_chars.update(simple)
            case _:
                continue
    traditional_chars = {c for word in simplified for c in word}
    return Spellings(
        {word: frozenset(simple) for word, simple in simplified.items()},
        frozenset(traditional_chars - simplified_chars),
    )


def read_unihan(lines: Iterable[str]) -> dict[str, str]:
    """Each character's most customary reading, the first of its kMandarin values, which is
    the mainland's (UAX #38), in NFC. Unihan_Readings.txt's lines: U+7684, the field and its
    values, tab-separated; # comments."""
    customary: dict[str, str] = {}
    for row in csv.reader(lines, delimiter="\t", quoting=csv.QUOTE_NONE):
        match row:
            case [code_point, field, values] if field == KMANDARIN:
                reading = unicodedata.normalize("NFC", values.split(" ")[0])
                customary[chr(int(code_point.removeprefix("U+"), 16))] = reading
            case _:
                continue
    return customary


# A stopgap until skolia-io/tracking#103 chooses a reading by part of speech: particles
# whose spoken reading, the one in running text, is neutral-tone, where kMandarin gives the
# citation form (啊 ā). 得 is mostly the complement particle (跑得快); its verb dé loses.
SPOKEN_FIRST: dict[str, str] = {"得": "de", "啊": "a", "啦": "la"}


def customary_first(said: Sequence[Pronunciation], customary: str | None) -> list[Pronunciation]:
    """The readings with the customary one first and the rest in their order: the one whose
    only syllable is customary, both in NFC. Case counts, so a proper noun's capitalised
    reading is never Unihan's, which are lowercase."""

    def is_customary(pronunciation: Pronunciation) -> bool:
        given = [unicodedata.normalize("NFC", s) for s in pronunciation.get("pinyin", [])]
        return customary is not None and given == [customary]

    return [p for p in said if is_customary(p)] + [p for p in said if not is_customary(p)]


class Source:
    """Kaikki's Chinese entries under the simplified spellings CC-CEDICT pairs them with,
    each character's most customary reading first (Unihan's)."""

    attribution = ATTRIBUTION
    grammar_tags: frozenset[str] = frozenset()

    def __init__(self, cedict: Path, unihan: Path) -> None:
        with cedict.open(encoding="utf-8") as lines:
            self._spellings = read_cedict(lines)
        with zipfile.ZipFile(unihan) as archive, archive.open(UNIHAN_READINGS) as readings:
            self._customary = read_unihan(io.TextIOWrapper(readings, encoding="utf-8", newline=""))
        self._version = f"cedict-{_sha256(cedict)[:12]}+unihan-{_sha256(unihan)[:12]}"

    @property
    def version(self) -> str:
        return self._version

    def entries(self, entry: KaikkiEntry) -> list[KaikkiEntry]:
        """The entry under each of its simplified spellings (spellings)."""
        if _word_and_upos(entry) is None:
            return []
        return [_respelled(entry, spelling) for spelling in self.spellings(entry)]

    def spellings(self, entry: KaikkiEntry) -> list[str]:
        """The simplified spellings of the entry's word: CC-CEDICT's for it and its own
        forms', and the word itself when CC-CEDICT pairs it with itself, or doesn't know it
        and nothing makes it traditional."""
        word = entry.get("word", "")
        given = [
            spelling
            for form in entry.get("forms", [])
            if form.get("tags") == SIMPLIFIED_FORM_TAGS and (spelling := form.get("form"))
        ]
        paired = self._spellings.simplified.get(word, frozenset())
        itself = word in paired or not (
            given or paired or set(word) & self._spellings.traditional_only
        )
        return list(dict.fromkeys(([word] if itself else []) + sorted(paired - {word}) + given))

    def convert(self, entry: KaikkiEntry) -> Converted | None:
        found = _word_and_upos(entry)
        if found is None:
            return None
        word, upos = found
        senses = [s for k in entry.get("senses", []) if (s := _sense(k)) is not None]
        return Converted(word, upos, senses) if senses else None

    def pronounce(self, entry: KaikkiEntry) -> Pronounced | None:
        found = _word_and_upos(entry)
        if found is None:
            return None
        word, upos = found
        sounds = entry.get("sounds", [])
        said = pronunciations(sounds, word)
        heard = recordings(sounds, said)
        return Pronounced(word, upos, said, heard) if said or heard else None

    def order_by_usage(self, word: str, said: list[Pronunciation]) -> list[Pronunciation]:
        return customary_first(said, SPOKEN_FIRST.get(word, self._customary.get(word)))

    def paradigms(self, lemma: str, upos: Upos) -> list[Paradigm]:
        return []

    def hand_entries(self) -> Iterable[Converted]:
        return ()


def _sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _word_and_upos(entry: KaikkiEntry) -> tuple[str, tuple[Upos, ...]] | None:
    word, upos = entry.get("word", ""), KAIKKI_POS.get(entry.get("pos", ""))
    if upos is None or not word or " " in word:
        return None
    return word, upos


def _respelled(entry: KaikkiEntry, word: str) -> KaikkiEntry:
    if word == entry.get("word"):
        return entry
    respelled = entry.copy()
    respelled["word"] = word
    return respelled


def _sense(kaikki_sense: KaikkiSense) -> Sense | None:
    """A Mandarin sense, or one for every variety, without the varieties' tags, and its
    examples in simplified characters: Wiktionary gives each in both scripts."""
    tags = set(kaikki_sense.get("tags", []))
    if tags & DIALECTS or (tags & OTHER_VARIETIES and MANDARIN not in tags):
        return None
    simplified = kaikki_sense.copy()
    simplified["examples"] = [
        example
        for example in kaikki_sense.get("examples", [])
        if TRADITIONAL not in example.get("tags", [])
    ]
    sense = kaikki_senses.sense(simplified, kaikki.INFLECTION_TAGS, [])
    if sense is not None:
        sense["tags"] = [t for t in sense["tags"] if t not in VARIETY_TAGS]
    return sense


def pronunciations(sounds: Iterable[KaikkiSound], word: str) -> list[Pronunciation]:
    """Each standard mainland reading once: its pinyin's syllables, and the Sinological IPA
    Wiktionary gives after it, past the other romanisations and the readings that aren't
    standard (méiyou, toneless, between méiyǒu and its IPA), with the same tags. A reading
    without IPA is left out, and one whose pinyin isn't syllables (3D, B-chāo)."""
    characters = syllables.han_characters(word)
    found: list[Pronunciation] = []
    reading: tuple[str, KaikkiSound] | None = None
    for sound in sounds:
        tags = sound.get("tags", [])
        if PINYIN in tags:
            if (text := _pinyin(sound)) is not None:
                reading = (text, sound)
        elif IPA in tags and reading is not None:
            text, pinyin = reading
            if (transcription := sound.get("ipa")) and _same_reading(pinyin, sound):
                ipa_syllables = len(transcription.strip("/").split())
                split = syllables.split(text, ipa_syllables, characters)
                if split is None:
                    log.info("dropped unsplittable pinyin", word=word, pinyin=text)
                else:
                    found = merge(found, [{"ipa": transcription, "pinyin": split.syllables}])
            reading = None
    return found


def _same_reading(pinyin: KaikkiSound, ipa: KaikkiSound) -> bool:
    return set(pinyin.get("tags", [])) - {PINYIN} == set(ipa.get("tags", [])) - {IPA} and (
        pinyin.get("raw_tags", []) == ipa.get("raw_tags", [])
    )


def _pinyin(sound: KaikkiSound) -> str | None:
    """The sound's pinyin if it's a standard mainland reading."""
    tags = set(sound.get("tags", []))
    if tags >= STANDARD_ON_MAINLAND:
        tags.discard(VARIANT)
    text = sound.get("zh_pron", "").split(" (")[0].split(" [")[0].strip()
    if not text or PINYIN not in tags or not tags >= STANDARD or tags & NOT_STANDARD_READING:
        return None
    if TAIWAN in tags and MAINLAND not in tags:
        return None
    labels = sound.get("raw_tags", [])
    if any(word in label for label in labels for word in NOT_STANDARD_LABELS):
        return None
    return text


def recordings(sounds: Iterable[KaikkiSound], said: Sequence[Pronunciation]) -> list[Recording]:
    """Mandarin recordings that aren't a dialect's or another variety's. One of
    Wiktionary's own (zh-xué.ogg) only if it's one of the readings: a page sometimes
    carries a character's (學習 has zh-xué.ogg)."""
    readings = {"".join(p["pinyin"]).lower() for p in said if "pinyin" in p}
    found: list[Recording] = []
    for sound in sounds:
        audio, mp3_url = sound.get("audio"), sound.get("mp3_url")
        tags = set(sound.get("tags", []))
        if not (audio and mp3_url) or MANDARIN not in tags:
            continue
        if tags & NOT_STANDARD_RECORDING:
            continue
        name = audio.lower()
        if name.startswith(RECORDING_PREFIX) and name.endswith(RECORDING_SUFFIX):
            spoken = name.removeprefix(RECORDING_PREFIX).removesuffix(RECORDING_SUFFIX)
            if spoken.translate(PINYIN_SEPARATORS) not in readings:
                continue
        recording: Recording = {"audio": audio, "mp3_url": mp3_url}
        if given := sound.get("tags"):
            recording["tags"] = given
        found = merge_recordings(found, [recording])
    return found
