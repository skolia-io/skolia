"""Russian lexicon: Kaikki's Russian entries, with their tables as paradigms.

English Wiktionary gives each Russian noun's and adjective's declension and each verb's
conjugation, every form with its stress marked, so the paradigms come from there
(ru_forms.py). Entries are keyed as the analyser's lemmas are spelled, е for every ё
(skolia.lemma.lemma_key), and each keeps the dictionary's spelling, with its stress
marked, as its canonical form.
"""

# ruff: noqa: RUF001, RUF002, RUF003 (Cyrillic letters that look like Latin ones)

from collections.abc import Iterable, Iterator, Mapping, Sequence

from skolia.lemma import lemma_key
from skolia.ud import Case, Feats, Gender, Upos

from .. import kaikki
from .. import senses as kaikki_senses
from ..inflections import paradigm, unique
from ..kaikki import KaikkiEntry, KaikkiForm, KaikkiSense, KaikkiSound, KaikkiTarget
from ..pronunciation import PHONETIC, pronunciations, recordings
from ..schema import Accent, AspectPartner, Form, Paradigm, Pronunciation, Relation
from ..source import Converted, Pronounced
from . import ru_forms
from .ru_forms import ANIMACIES, ASPECTS, CASES, GENDERS, Row

LANG = "ru"

ATTRIBUTION = (
    "Meanings, forms and pronunciations from Wiktionary (https://en.wiktionary.org) via "
    "kaikki.org, CC BY-SA 4.0"
)

# Parts of speech are kaikki.POS, but for DETERMINERS. Where the analyser differs (быть as
# AUX, что as SCONJ), a bundle falls back to the same lemma under another UPOS. Left out:
# affixes, letters, symbols; phrases and proverbs become multi-word expressions later.

# The words UD SynTagRus has as DET at least three times, as lemma keys. Wiktionary calls
# most of them pronouns and some adjectives.
DETERMINERS = frozenset(
    {
        "этот",
        "который",
        "свой",
        "весь",
        "тот",
        "такой",
        "другой",
        "наш",
        "его",
        "самый",
        "сам",
        "их",
        "мой",
        "какой",
        "каждый",
        "ее",
        "некоторый",
        "какой-то",
        "многий",
        "любой",
        "никакой",
        "иной",
        "сей",
        "всякий",
        "остальной",
        "ваш",
        "некий",
        "твой",
        "какой-нибудь",
        "прочий",
        "чей",
        "какой-либо",
        "таков",
        "каков",
        "таковой",
        "чей-то",
        "кой",
        "кое-какой",
        "такой-то",
        "всяческий",
        "этакий",
        "никой",
        "ничей",
        "каковой",
        "ихний",
        "оный",
        "один",
    }
)
DETERMINER_POS = frozenset({"pron", "det", "adj"})
NUMERAL_POS = "num"
"""один is a numeral and a determiner."""

INFLECTION_TAGS = (
    kaikki.INFLECTION_TAGS | CASES.keys() | {"future", "short-form", "adverbial", "infinitive"}
)
# Not comparative or superlative: SynTagRus has лу́чший and вы́сший as lemmas
# Wiktionary's tags for a word's gender, animacy and aspect, which its grammar says
GRAMMAR_TAGS = frozenset({*GENDERS, *ANIMACIES, *ASPECTS})

CANONICAL_TAG = "canonical"
"""Kaikki's tag for the headword as the entry writes it: соба́ка."""
PERSONAL_TAG = "personal"
"""On the cells of the one table Wiktionary gives every personal pronoun, all of them in
it: PERSONAL has each one's own forms."""

type Cases = Mapping[Case, Sequence[str]]

# lemma -> what all its forms share, and its forms by case, stress marked as Wiktionary
# does. SynTagRus gives его, её and их the lemmas он, она and они.
THIRD_PERSON: Cases = {
    "Gen": ("его́", "него́"),
    "Dat": ("ему́", "нему́"),
    "Acc": ("его́", "него́"),
    "Ins": ("им", "ним"),
    "Loc": ("нём",),
}
PERSONAL: Mapping[str, tuple[Feats, Cases]] = {
    "я": (
        {"Number": "Sing", "Person": "1"},
        {
            "Nom": ("я",),
            "Gen": ("меня́",),
            "Dat": ("мне",),
            "Acc": ("меня́",),
            "Ins": ("мной", "мно́ю"),
            "Loc": ("мне",),
        },
    ),
    "ты": (
        {"Number": "Sing", "Person": "2"},
        {
            "Nom": ("ты",),
            "Gen": ("тебя́",),
            "Dat": ("тебе́",),
            "Acc": ("тебя́",),
            "Ins": ("тобо́й", "тобо́ю"),
            "Loc": ("тебе́",),
        },
    ),
    "он": (
        {"Gender": "Masc", "Number": "Sing", "Person": "3"},
        {"Nom": ("он",), **THIRD_PERSON},
    ),
    "оно": (
        {"Gender": "Neut", "Number": "Sing", "Person": "3"},
        {"Nom": ("оно́",), **THIRD_PERSON},
    ),
    "она": (
        {"Gender": "Fem", "Number": "Sing", "Person": "3"},
        {
            "Nom": ("она́",),
            "Gen": ("её", "неё"),
            "Dat": ("ей", "ней"),
            "Acc": ("её", "неё"),
            "Ins": ("ей", "ней", "е́ю", "не́ю"),
            "Loc": ("ней",),
        },
    ),
    "мы": (
        {"Number": "Plur", "Person": "1"},
        {
            "Nom": ("мы",),
            "Gen": ("нас",),
            "Dat": ("нам",),
            "Acc": ("нас",),
            "Ins": ("на́ми",),
            "Loc": ("нас",),
        },
    ),
    "вы": (
        {"Number": "Plur", "Person": "2"},
        {
            "Nom": ("вы",),
            "Gen": ("вас",),
            "Dat": ("вам",),
            "Acc": ("вас",),
            "Ins": ("ва́ми",),
            "Loc": ("вас",),
        },
    ),
    "они": (
        {"Number": "Plur", "Person": "3"},
        {
            "Nom": ("они́",),
            "Gen": ("их", "них"),
            "Dat": ("им", "ним"),
            "Acc": ("их", "них"),
            "Ins": ("и́ми", "ни́ми"),
            "Loc": ("них",),
        },
    ),
    "себя": (
        {},
        {
            "Gen": ("себя́",),
            "Dat": ("себе́",),
            "Acc": ("себя́",),
            "Ins": ("собо́й", "собо́ю"),
            "Loc": ("себе́",),
        },
    ),
}


class Source:
    attribution = ATTRIBUTION
    grammar_tags = GRAMMAR_TAGS
    version = ""

    def entries(self, entry: KaikkiEntry) -> Iterable[KaikkiEntry]:
        """The entry under its lemma key, and for a word with ё its sounds under the
        spelling with ё too, so a text that writes the ё finds how it's said."""
        word = entry.get("word", "")
        yield _keyed(entry)
        if lemma_key(LANG, word) != word:
            spoken: KaikkiEntry = {"word": word, "sounds": entry.get("sounds", [])}
            if "pos" in entry:
                spoken["pos"] = entry["pos"]
            yield spoken

    def convert(self, entry: KaikkiEntry) -> Converted | None:
        word, pos = entry.get("word", ""), entry.get("pos", "")
        upos = _upos(word, pos)
        if upos is None or not word or " " in word:
            return None
        kaikki_forms = entry.get("forms", [])
        head = list(ru_forms.headline(kaikki_forms))
        gender = _gender(entry, head) if upos[0] in ("NOUN", "PROPN", "PRON") else None
        when: list[Feats] = [{"Gender": gender}] if gender and upos[0] == "NOUN" else []
        senses = [
            s
            for kaikki_sense in entry.get("senses", [])
            if (s := kaikki_senses.sense(kaikki_sense, INFLECTION_TAGS, when)) is not None
        ]
        if not senses:
            return None
        derived = kaikki_senses.relations(entry, INFLECTION_TAGS, GRAMMAR_TAGS)
        # еще́, which Wiktionary calls another spelling of ещё, has ещё's own key
        relations = [r for r in derived if r["lemma"] != word]
        relations += _aspect_partners(pos, head, word)
        forms = unique(_forms(word, upos[0], gender, kaikki_forms))
        return Converted(word, upos, senses, relations, paradigm(forms), _canonical(word, head))

    def pronounce(self, entry: KaikkiEntry) -> Pronounced | None:
        word, pos = entry.get("word", ""), entry.get("pos", "")
        upos = _upos(word, pos)
        if upos is None or not word or " " in word:
            return None
        sounds = entry.get("sounds", [])
        found, heard = pronunciations(sounds, _accents, PHONETIC), recordings(sounds)
        return Pronounced(word, upos, found, heard) if found or heard else None

    def order_by_usage(self, word: str, said: list[Pronunciation]) -> list[Pronunciation]:
        return said

    def paradigms(self, lemma: str, upos: Upos) -> list[Paradigm]:
        return []

    def hand_entries(self) -> Iterable[Converted]:
        return ()


def _key(word: str) -> str:
    """A word Wiktionary names, which may have its stress marked, as a lemma key."""
    spelled = ru_forms.spelling(word)
    return lemma_key(LANG, spelled.plain if spelled else word)


def _keyed(entry: KaikkiEntry) -> KaikkiEntry:
    """The entry with its word, and the words its senses point at, as lemma keys. The
    word as Wiktionary spells it stays as a canonical form, which an entry whose headword
    needs no stress mark (учёный) doesn't otherwise have."""
    word = entry.get("word", "")
    kaikki_forms = entry.get("forms", [])
    keyed = entry.copy()
    keyed["word"] = lemma_key(LANG, word)
    if not any(CANONICAL_TAG in f.get("tags", []) for f in kaikki_forms):
        keyed["forms"] = [{"form": word, "tags": [CANONICAL_TAG]}, *kaikki_forms]
    keyed["senses"] = [_keyed_sense(sense) for sense in entry.get("senses", [])]
    return keyed


def _keyed_sense(sense: KaikkiSense) -> KaikkiSense:
    keyed = sense.copy()
    if "form_of" in sense:
        keyed["form_of"] = _keyed_targets(sense["form_of"])
    if "alt_of" in sense:
        keyed["alt_of"] = _keyed_targets(sense["alt_of"])
    if "derived" in sense:
        keyed["derived"] = _keyed_targets(sense["derived"])
    return keyed


def _keyed_targets(targets: Iterable[KaikkiTarget]) -> list[KaikkiTarget]:
    keyed: list[KaikkiTarget] = []
    for target in targets:
        copy = target.copy()
        if "word" in target:
            copy["word"] = _key(target["word"])
        keyed.append(copy)
    return keyed


def _upos(word: str, pos: str) -> tuple[Upos, ...] | None:
    if word in DETERMINERS:
        if pos in DETERMINER_POS:
            return ("DET",)
        if pos == NUMERAL_POS:
            return ("NUM", "DET")
    upos = kaikki.POS.get(pos)
    return None if upos is None else (upos,)


def _gender(entry: KaikkiEntry, head: Iterable[Row]) -> Gender | None:
    """The word's one gender: Kaikki tags the headword with it, or else every sense."""
    senses = [set(sense.get("tags", [])) for sense in entry.get("senses", [])]
    shared: set[str] = senses[0].intersection(*senses[1:]) if senses else set()
    tags = shared.union(*(row.tags for row in head if CANONICAL_TAG in row.tags))
    found: list[Gender] = [gender for tag, gender in GENDERS.items() if tag in tags]
    return found[0] if len(found) == 1 else None


def _forms(
    word: str, upos: Upos, gender: Gender | None, kaikki_forms: Sequence[KaikkiForm]
) -> Iterator[Form]:
    head, rows = list(ru_forms.headline(kaikki_forms)), ru_forms.table(kaikki_forms)
    if any(PERSONAL_TAG in row.tags for row in rows):
        yield from _personal(word)
        return
    match upos:
        case "VERB":
            yield from ru_forms.conjugated(word, rows, transitive=ru_forms.transitive(kaikki_forms))
        case "NOUN" | "PROPN" | "PRON":
            yield from ru_forms.declined(rows, upos, gender, ru_forms.animacies(rows))
        case "ADJ":
            yield from ru_forms.declined(rows, upos, None, ())
            yield from ru_forms.comparatives(head)
        case "DET" | "NUM":
            yield from ru_forms.declined(rows, upos, None, ())
        case _:
            return


def _personal(lemma: str) -> Iterator[Form]:
    shared, cases = PERSONAL.get(lemma, ({}, {}))
    for case, marked in cases.items():
        for text in marked:
            spelled = ru_forms.spelling(text)
            if spelled is not None:
                yield ru_forms.form(spelled, {**shared, "Case": case})


def _canonical(lemma: str, head: Iterable[Row]) -> str | None:
    """The headword as Wiktionary writes it, the first where it gives several (Айо́ва, and
    А́йова); None when that's the lemma."""
    written = next((row.spelling.marked for row in head if CANONICAL_TAG in row.tags), lemma)
    return None if written == lemma else written


def _aspect_partners(pos: str, head: Iterable[Row], word: str) -> Iterator[Relation]:
    """Wiktionary lists a verb's aspect partner as a form tagged only with its aspect."""
    if pos != "verb":
        return
    for spelled, tags in head:
        partner = lemma_key(LANG, spelled.plain)
        match list(tags):
            case [tag] if tag in ASPECTS and partner != word:
                found: AspectPartner = {
                    "kind": "aspect-partner",
                    "lemma": partner,
                    "aspect": ASPECTS[tag],
                }
                yield found
            case _:
                pass


def _accents(sound: KaikkiSound) -> list[Accent] | None:
    """The standard pronunciation: Wiktionary labels the others (dialectal, dated,
    Saint Petersburg)."""
    if sound.get("tags") or sound.get("note") or sound.get("raw_tags"):
        return None
    return []
