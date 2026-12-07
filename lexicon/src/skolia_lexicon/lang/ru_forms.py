"""Russian forms from Wiktionary's tables, with the features UD SynTagRus gives them, which
the parser is trained on: the prepositional and the second locative are both Case=Loc, a
perfective's present-tense forms are Tense=Fut, a verb in -ся is Voice=Mid, a participle
is a form of its verb and declines like an adjective.

Wiktionary marks stress with an acute accent after the vowel (соба́ка). Forms are stored
as they are printed, without it, and as Wiktionary writes them beside that (Form.marked).
"""

# ruff: noqa: RUF001, RUF002, RUF003 (Cyrillic letters that look like Latin ones)

import re
from collections.abc import Iterable, Iterator, Mapping, Sequence
from typing import NamedTuple, cast

from skolia.ud import Animacy, Aspect, Case, Feats, Gender, Number, Tense, Upos, Voice

from .. import kaikki
from ..kaikki import KaikkiForm
from ..schema import Form

ACUTE = "́"
# Secondary stress, which compounds have (дрѐвнегре́ческий), isn't kept
WITHOUT_SECONDARY_STRESS = str.maketrans({"̀": None, "ѐ": "е", "ѝ": "и", "Ѐ": "Е", "Ѝ": "И"})
VOWELS = frozenset("аеёиоуыэюяАЕЁИОУЫЭЮЯ")
# Today's alphabet only: no pre-reform letters (ѣ, і), transliterations or footnote marks
WORD = re.compile(r"[а-яё]+(?:-[а-яё]+)*", re.IGNORECASE)

TABLE_TAG = "table-tags"
"""Kaikki's row before each inflection table: the forms before the first are the headword
line's."""
SKIPPED_FORM_TAGS = kaikki.SKIPPED_FORM_TAGS | {"dated"}
# Tags that say nothing about which form a row is
IGNORED_FORM_TAGS = frozenset({"irregular", "possessive"})
SHORT_TAG = "short-form"
COMPARATIVE_TAG = "comparative"
OPTIONAL_PREFIX = "(по)"
"""Wiktionary writes a comparative and its по- form as one, (по)бо́льше: both are forms."""
LOCATIVE_TAG = "locative"
LOCATIVE_PREPOSITIONS = ("в ", "во ", "на ")
"""Wiktionary gives the second locative with its preposition: в году́."""
TRANSITIVE = "transitive"
"""A word of a verb's table-tags row, which describes the verb: imperfective transitive."""
# A comparative that declines (бо́льший) is a word of its own
ADJECTIVE_ENDINGS = ("ий", "ый", "ой")

CASES: Mapping[str, Case] = {
    "nominative": "Nom",
    "genitive": "Gen",
    "dative": "Dat",
    "accusative": "Acc",
    "instrumental": "Ins",
    "prepositional": "Loc",
    "locative": "Loc",
    "partitive": "Par",
    "vocative": "Voc",
}
GENDERS: Mapping[str, Gender] = {"masculine": "Masc", "feminine": "Fem", "neuter": "Neut"}
ANIMACIES: Mapping[str, Animacy] = {"animate": "Anim", "inanimate": "Inan"}
ASPECTS: Mapping[str, Aspect] = {"imperfective": "Imp", "perfective": "Perf"}
TENSES: Mapping[str, Tense] = {"present": "Pres", "past": "Past", "future": "Fut"}

REFLEXIVE_ENDINGS = ("ся", "сь")
MIDDLE_WITHOUT_REFLEXIVE = ("стать", "сесть", "лечь")
"""Verbs, with their prefixed ones, whose imperfective is in -ся (станови́ться, сади́ться,
ложи́ться)."""
PARTICIPLE_REFLEXIVE = "ся"
"""A participle's is -ся after a vowel too: боя́щаяся."""


class Row(NamedTuple):
    """One cell of a Wiktionary table."""

    spelling: "Word"
    tags: frozenset[str]


class Word(NamedTuple):
    plain: str
    """As printed: города."""
    marked: str
    """With its stress marked: го́рода. The same as plain when there's no mark to make."""


def spelling(marked: str) -> Word | None:
    """го́рода as it's printed and as a dictionary writes it; None for what isn't one word
    in today's alphabet. A word of one syllable has no stress to mark, though Wiktionary's
    tables mark it (кто́); a word with ё and no accent is stressed on the ё."""
    letters: list[str] = []
    accented: list[str] = []
    for char in marked.translate(WITHOUT_SECONDARY_STRESS):
        if char != ACUTE:
            letters.append(char)
            accented.append(char)
        elif letters and letters[-1] in VOWELS:
            accented.append(char)
    plain = "".join(letters)
    if WORD.fullmatch(plain) is None:
        return None
    syllables = sum(letter in VOWELS for letter in plain)
    return Word(plain, "".join(accented) if syllables > 1 else plain)


def form(spelled: Word, feats: Feats) -> Form:
    made: Form = {"form": spelled.plain, "xpos": "", "feats": feats}
    if spelled.marked != spelled.plain:
        made["marked"] = spelled.marked
    return made


def _marked(marked: str, feats: Feats) -> Iterator[Form]:
    spelled = spelling(marked)
    if spelled is not None:
        yield form(spelled, feats)


def _with(feats: Feats, **more: str | None) -> Feats:
    return cast(Feats, {**feats, **{k: v for k, v in more.items() if v is not None}})


def headline(kaikki_forms: Iterable[KaikkiForm]) -> Iterator[Row]:
    """The forms Wiktionary gives on the headword line, before any table."""
    for kaikki_form in kaikki_forms:
        tags = frozenset(kaikki_form.get("tags", []))
        if TABLE_TAG in tags:
            return
        if tags & SKIPPED_FORM_TAGS:
            continue
        text = kaikki_form.get("form", "")
        bare = text.removeprefix(OPTIONAL_PREFIX)
        for marked in dict.fromkeys(
            (bare, text.replace(OPTIONAL_PREFIX, OPTIONAL_PREFIX[1:-1], 1))
        ):
            spelled = spelling(marked)
            if spelled is not None:
                yield Row(spelled, tags)


def table(kaikki_forms: Iterable[KaikkiForm]) -> list[Row]:
    """The cells of the entry's inflection tables that are one word of today's Russian:
    not the pre-reform spellings Wiktionary lists beside them, nor a future like бу́ду
    де́лать."""
    rows: list[Row] = []
    in_table = False
    for kaikki_form in kaikki_forms:
        tags = frozenset(kaikki_form.get("tags", []))
        if TABLE_TAG in tags:
            in_table = True
        elif in_table and not tags & SKIPPED_FORM_TAGS:
            text = kaikki_form.get("form", "")
            if LOCATIVE_TAG in tags:
                text = next(
                    (text.removeprefix(p) for p in LOCATIVE_PREPOSITIONS if text.startswith(p)),
                    text,
                )
            spelled = spelling(text)
            if spelled is not None:
                rows.append(Row(spelled, tags - IGNORED_FORM_TAGS))
    return rows


def transitive(kaikki_forms: Iterable[KaikkiForm]) -> bool:
    return any(
        TABLE_TAG in kaikki_form.get("tags", [])
        and TRANSITIVE in kaikki_form.get("form", "").split()
        for kaikki_form in kaikki_forms
    )


def animacies(rows: Iterable[Row]) -> list[Animacy]:
    """What a noun's table shows. A noun that is both (ма́ма: a mother, a motherboard) has
    an accusative for each. Otherwise an animate noun's accusative is its genitive and
    an inanimate's its nominative: every noun shows it in the plural and a masculine in
    the singular."""
    cells: dict[frozenset[str], set[str]] = {}
    for row in rows:
        cells.setdefault(row.tags, set()).add(row.spelling.plain)
    both: list[Animacy] = [a for tag, a in ANIMACIES.items() if any(tag in tags for tags in cells)]
    if both:
        return both
    for number in ("plural", "singular"):
        nominative, genitive, accusative = (
            cells.get(frozenset({case, number}), set())
            for case in ("nominative", "genitive", "accusative")
        )
        if not accusative or nominative == genitive:
            continue
        if accusative == genitive:
            return ["Anim"]
        if accusative == nominative:
            return ["Inan"]
    return []


def declined(
    rows: Iterable[Row], upos: Upos, gender: Gender | None, word_animacies: Sequence[Animacy]
) -> Iterator[Form]:
    """A noun's, adjective's, pronoun's or numeral's table. A noun's cells are a case and
    a number, and every form has the noun's gender and animacy. An adjective's are a case
    and a gender, several where they share a form (большо́го: masculine and neuter), or
    plural; animacy is only on the accusatives that differ by it. The short forms have no
    case. A numeral like пять has neither gender nor number (_numeral)."""
    found = list(_declined(rows, upos, gender, word_animacies))
    return _numeral(found) if upos == "NUM" else iter(found)


def _numeral(found: list[Form]) -> Iterator[Form]:
    """Only оди́н has a number. A numeral with a gender has it in every case, though only
    the nominative and accusative show it (два, две; двух), and every accusative is
    animate or inanimate, though only some differ (две)."""
    if not any(f["feats"].get("Number") == "Plur" for f in found):
        for numeral_form in found:
            numeral_form["feats"].pop("Number", None)
    gendered = any("Gender" in f["feats"] for f in found)
    for numeral_form in found:
        feats = numeral_form["feats"]
        genders = (
            list(GENDERS.values())
            if gendered and "Gender" not in feats and "Number" not in feats
            else [None]
        )
        animacies = (
            list(ANIMACIES.values())
            if feats.get("Case") == "Acc" and "Animacy" not in feats
            else [None]
        )
        for gender in genders:
            for animacy in animacies:
                with_both = _with(feats, Gender=gender, Animacy=animacy)
                yield cast(Form, {**numeral_form, "feats": with_both})


def _declined(
    rows: Iterable[Row], upos: Upos, gender: Gender | None, word_animacies: Sequence[Animacy]
) -> Iterator[Form]:
    for spelled, tags in rows:
        cases: list[Case] = [CASES[t] for t in tags if t in CASES]
        genders = [g for t, g in GENDERS.items() if t in tags]
        numbers = [n for t, n in kaikki.NUMBER_TAGS.items() if t in tags]
        own_animacies = [ANIMACIES[t] for t in tags if t in ANIMACIES]
        short = SHORT_TAG in tags
        rest = tags - CASES.keys() - GENDERS.keys() - kaikki.NUMBER_TAGS.keys() - ANIMACIES.keys()
        if rest - {SHORT_TAG} or len(cases) != (0 if short else 1):
            continue
        feats: Feats = {}
        if short:
            feats["Variant"] = "Short"
        else:
            feats["Case"] = cases[0]
        if upos == "ADJ":
            feats["Degree"] = "Pos"
        for animacy in own_animacies or word_animacies or [None]:
            animate = _with(feats, Animacy=animacy)
            if genders:
                for own in genders:
                    yield form(spelled, _with(animate, Gender=own, Number="Sing"))
            elif numbers:
                for number in numbers:
                    yield form(spelled, _with(animate, Gender=gender, Number=number))
            else:
                yield form(spelled, _with(animate, Gender=gender))


def comparatives(head: Iterable[Row]) -> Iterator[Form]:
    """An adjective's comparative, from its headword line: бо́льше, краси́вее."""
    for spelled, tags in head:
        if tags == frozenset({COMPARATIVE_TAG}) and not spelled.plain.endswith(ADJECTIVE_ENDINGS):
            yield form(spelled, {"Degree": "Cmp"})


def aspect(rows: Iterable[Row]) -> Aspect | None:
    """The verb's aspect, which its infinitive's row says; None for a verb of both."""
    found: set[Aspect] = {
        ASPECTS[t] for _, tags in rows if "infinitive" in tags for t in tags if t in ASPECTS
    }
    return found.pop() if len(found) == 1 else None


def conjugated(word: str, rows: Sequence[Row], *, transitive: bool = False) -> Iterator[Form]:
    """A verb's table: its infinitive, finite forms and converbs, and each participle
    declined (participle_forms). A verb in -ся is Voice=Mid, and so, as often as not, are
    the few SynTagRus pairs with one (MIDDLE_WITHOUT_REFLEXIVE), whose forms get both
    voices. A transitive imperfective's forms with -ся added are its passive
    (стро́ится, of стро́ить)."""
    reflexive = word.endswith(REFLEXIVE_ENDINGS)
    own_aspect = aspect(rows)
    voices: list[Voice] = ["Mid"] if reflexive else ["Act"]
    if word.endswith(MIDDLE_WITHOUT_REFLEXIVE):
        voices.append("Mid")
    for voice in voices:
        active = list(_conjugated(rows, _with({"Voice": voice}, Aspect=own_aspect)))
        yield from active
        if transitive and voice == "Act" and own_aspect != "Perf":
            yield from (_passive(f) for f in active if f["feats"].get("Voice") == "Act")


def _passive(active: Form) -> Form:
    text = active["form"]
    participle = active["feats"].get("VerbForm") == "Part"
    ending = "сь" if text[-1] in VOWELS and not participle else "ся"
    passive: Form = {
        "form": text + ending,
        "xpos": active["xpos"],
        "feats": _with(active["feats"], Voice="Pass"),
    }
    if "marked" in active:
        passive["marked"] = active["marked"] + ending
    return passive


def _conjugated(rows: Sequence[Row], base: Feats) -> Iterator[Form]:
    for spelled, tags in rows:
        persons = [kaikki.PERSON_TAGS[t] for t in tags if t in kaikki.PERSON_TAGS]
        numbers = [kaikki.NUMBER_TAGS[t] for t in tags if t in kaikki.NUMBER_TAGS]
        genders = [GENDERS[t] for t in tags if t in GENDERS]
        tenses = [TENSES[t] for t in tags if t in TENSES]
        if "infinitive" in tags:
            yield form(spelled, _with(base, VerbForm="Inf"))
        elif "participle" in tags and len(tenses) == 1:
            if "adverbial" in tags:
                yield form(spelled, _with(base, Tense=tenses[0], VerbForm="Conv"))
            elif "active" in tags or "passive" in tags:
                voice = "Pass" if "passive" in tags else base.get("Voice")
                yield from participle_forms(
                    spelled, _with(base, Tense=tenses[0], VerbForm="Part", Voice=voice)
                )
        elif len(numbers) != 1:
            continue
        elif "imperative" in tags:
            feats = _with(base, Mood="Imp", Number=numbers[0], Person="2", VerbForm="Fin")
            yield form(spelled, feats)
        elif tenses == ["Past"] and len(genders) == 1:
            # The plural is one form, listed under each gender
            gender = genders[0] if numbers[0] == "Sing" else None
            feats = _with(base, Mood="Ind", Number=numbers[0], Tense="Past", VerbForm="Fin")
            yield form(spelled, _with(feats, Gender=gender))
        elif len(tenses) == 1 and len(persons) == 1:
            feats = _with(base, Mood="Ind", Number=numbers[0], Person=persons[0], VerbForm="Fin")
            yield form(spelled, _with(feats, Tense=tenses[0]))


class Ending(NamedTuple):
    """One cell of an adjective's declension: its ending after a hard stem (-ый) and
    after a sibilant (-щий, -ший)."""

    hard: str
    sibilant: str
    case: Case
    gender: Gender | None
    """None for the plural."""
    animacy: Animacy | None = None


def _oblique(gender: Gender) -> tuple[Ending, ...]:
    """The cases the masculine and the neuter share."""
    return (
        Ending("ого", "его", "Gen", gender),
        Ending("ому", "ему", "Dat", gender),
        Ending("ым", "им", "Ins", gender),
        Ending("ом", "ем", "Loc", gender),
    )


ENDINGS: tuple[Ending, ...] = (
    Ending("ый", "ий", "Nom", "Masc"),
    Ending("ого", "его", "Acc", "Masc", "Anim"),
    Ending("ый", "ий", "Acc", "Masc", "Inan"),
    *_oblique("Masc"),
    Ending("ое", "ее", "Nom", "Neut"),
    Ending("ое", "ее", "Acc", "Neut"),
    *_oblique("Neut"),
    Ending("ая", "ая", "Nom", "Fem"),
    Ending("ой", "ей", "Gen", "Fem"),
    Ending("ой", "ей", "Dat", "Fem"),
    Ending("ую", "ую", "Acc", "Fem"),
    Ending("ой", "ей", "Ins", "Fem"),
    Ending("ою", "ею", "Ins", "Fem"),
    Ending("ой", "ей", "Loc", "Fem"),
    Ending("ые", "ие", "Nom", None),
    Ending("ых", "их", "Gen", None),
    Ending("ым", "им", "Dat", None),
    Ending("ых", "их", "Acc", None, "Anim"),
    Ending("ые", "ие", "Acc", None, "Inan"),
    Ending("ыми", "ими", "Ins", None),
    Ending("ых", "их", "Loc", None),
)

# A passive participle's short forms: masculine, feminine, neuter, plural
SHORT_GENDERS: tuple[tuple[Gender | None, Number], ...] = (
    ("Masc", "Sing"),
    ("Fem", "Sing"),
    ("Neut", "Sing"),
    (None, "Plur"),
)
# The long form's ending -> what the short forms have for it. -ённый is stressed on its
# ending outside the masculine: решённый, решён, решена́.
SHORT_ENDINGS: Mapping[str, tuple[str, str, str, str]] = {
    "ённый": ("ён", "ена" + ACUTE, "ено" + ACUTE, "ены" + ACUTE),
    "нный": ("н", "на", "но", "ны"),
    "тый": ("т", "та", "то", "ты"),
    "мый": ("м", "ма", "мо", "мы"),
}
# Where the feminine's stress isn't the long form's for every verb: взя́тый, взята́
MOVING_STRESS = ("нный", "тый")


def participle_forms(nominative: Word, feats: Feats) -> Iterator[Form]:
    """Wiktionary gives a participle's masculine nominative (де́лающий); the rest follows
    an adjective's rule, the stress staying where it is. A passive one has short forms
    too (сде́лан). A reflexive verb's keeps its -ся after the ending: боя́щегося."""
    marked = nominative.marked
    reflexive = PARTICIPLE_REFLEXIVE if marked.endswith(PARTICIPLE_REFLEXIVE) else ""
    long_form = marked.removesuffix(reflexive)
    if not long_form.endswith(("ый", "ий")):
        return
    stem, sibilant = long_form[:-2], long_form.endswith("ий")
    for ending in ENDINGS:
        number: Number = "Sing" if ending.gender else "Plur"
        yield from _marked(
            stem + (ending.sibilant if sibilant else ending.hard) + reflexive,
            _with(
                feats,
                Case=ending.case,
                Gender=ending.gender,
                Number=number,
                Animacy=ending.animacy,
            ),
        )
    if feats.get("Voice") != "Pass":
        return
    for long_ending, short_endings in SHORT_ENDINGS.items():
        if not long_form.endswith(long_ending):
            continue
        short_stem = long_form.removesuffix(long_ending)
        for short_ending, (gender, number) in zip(short_endings, SHORT_GENDERS, strict=True):
            for short in _marked(
                short_stem + short_ending,
                _with(feats, Gender=gender, Number=number, Variant="Short"),
            ):
                if gender == "Fem" and long_ending in MOVING_STRESS:
                    short.pop("marked", None)
                yield short
        return
