# ruff: noqa: RUF001 (Cyrillic letters that look like Latin ones)
from skolia.ud import Feats
from skolia_lexicon.kaikki import KaikkiEntry, KaikkiForm
from skolia_lexicon.lang import ru as lexicon_ru
from skolia_lexicon.lang import ru_forms
from skolia_lexicon.schema import Form

TABLE: KaikkiForm = {"form": "no-table-tags", "tags": ["table-tags"]}


def texts(forms: list[Form], **feats: str) -> list[str]:
    return [f["form"] for f in forms if all(f["feats"].get(k) == v for k, v in feats.items())]


def feats_of(forms: list[Form], text: str) -> list[Feats]:
    return [f["feats"] for f in forms if f["form"] == text]


def test_marked_spelling_is_beside_the_printed_one() -> None:
    assert ru_forms.spelling("соба́ка") == ("собака", "соба́ка")
    assert ru_forms.spelling("кто́-нибу́дь") == ("кто-нибудь", "кто́-нибу́дь")


def test_yo_needs_no_mark() -> None:
    assert ru_forms.spelling("учёный") == ("учёный", "учёный")
    assert ru_forms.spelling("трёхэта́жный") == ("трёхэтажный", "трёхэта́жный")
    assert "marked" not in ru_forms.form(ru_forms.Word("учёный", "учёный"), {})


def test_one_syllable_has_no_stress() -> None:
    assert ru_forms.spelling("кто́") == ("кто", "кто")
    assert ru_forms.spelling("нём") == ("нём", "нём")


def test_secondary_stress_is_dropped() -> None:
    assert ru_forms.spelling("дрѐвнегре́ческий") == ("древнегреческий", "древнегре́ческий")


def test_only_one_word_of_todays_alphabet_is_a_form() -> None:
    assert ru_forms.spelling("бу́ду де́лать") is None
    assert ru_forms.spelling("гдѣ") is None
    assert ru_forms.spelling("до́мы^*") is None
    assert ru_forms.spelling("-") is None


def test_table_leaves_out_the_headword_line_and_dated_rows() -> None:
    rows = ru_forms.table(
        [
            {"form": "соба́ки", "tags": ["genitive"]},
            TABLE,
            {"form": "ru-noun-table", "tags": ["inflection-template"]},
            {"form": "соба́ка", "tags": ["nominative", "singular"]},
            {"form": "соба́къ", "tags": ["dated", "genitive", "plural"]},
        ]
    )
    assert [(row.spelling.plain, set(row.tags)) for row in rows] == [
        ("собака", {"nominative", "singular"})
    ]


def noun(*cells: tuple[str, str]) -> list[ru_forms.Row]:
    return ru_forms.table([TABLE, *({"form": text, "tags": tags.split()} for text, tags in cells)])


def test_noun_forms_have_its_gender_and_animacy() -> None:
    rows = noun(
        ("соба́ка", "nominative singular"),
        ("соба́ки", "genitive singular"),
        ("соба́ку", "accusative singular"),
        ("соба́ки", "nominative plural"),
        ("соба́к", "genitive plural"),
        ("соба́к", "accusative plural"),
    )
    assert ru_forms.animacies(rows) == ["Anim"]
    forms = list(ru_forms.declined(rows, "NOUN", "Fem", ["Anim"]))
    assert feats_of(forms, "собаку") == [
        {"Animacy": "Anim", "Case": "Acc", "Gender": "Fem", "Number": "Sing"}
    ]


def test_inanimate_accusative_is_the_nominative() -> None:
    rows = noun(
        ("столы́", "nominative plural"),
        ("столо́в", "genitive plural"),
        ("столы́", "accusative plural"),
    )
    assert ru_forms.animacies(rows) == ["Inan"]


def test_a_noun_of_both_animacies_has_each_form_as_both() -> None:
    rows = noun(
        ("ма́ма", "nominative singular"),
        ("ма́м", "accusative animate plural"),
        ("ма́мы", "accusative inanimate plural"),
    )
    assert ru_forms.animacies(rows) == ["Anim", "Inan"]
    forms = list(ru_forms.declined(rows, "NOUN", "Fem", ru_forms.animacies(rows)))
    assert [f["feats"].get("Animacy") for f in forms if f["form"] == "мама"] == ["Anim", "Inan"]
    assert [f["feats"].get("Animacy") for f in forms if f["form"] == "мам"] == ["Anim"]


def test_prepositional_and_second_locative_are_both_locative() -> None:
    rows = noun(("го́де", "prepositional singular"), ("в году́", "locative singular"))
    forms = list(ru_forms.declined(rows, "NOUN", "Masc", ["Inan"]))
    assert texts(forms, Case="Loc") == ["годе", "году"]
    assert forms[1].get("marked") == "году́"


def test_adjective_cell_is_each_gender_it_names() -> None:
    rows = noun(
        ("большо́го", "genitive masculine neuter"),
        ("большо́го", "accusative animate masculine"),
        ("больши́е", "nominative plural"),
        ("велика́", "feminine short-form"),
    )
    forms = list(ru_forms.declined(rows, "ADJ", None, ()))
    assert feats_of(forms, "большого") == [
        {"Case": "Gen", "Degree": "Pos", "Gender": "Masc", "Number": "Sing"},
        {"Case": "Gen", "Degree": "Pos", "Gender": "Neut", "Number": "Sing"},
        {"Animacy": "Anim", "Case": "Acc", "Degree": "Pos", "Gender": "Masc", "Number": "Sing"},
    ]
    assert feats_of(forms, "большие") == [{"Case": "Nom", "Degree": "Pos", "Number": "Plur"}]
    assert feats_of(forms, "велика") == [
        {"Degree": "Pos", "Gender": "Fem", "Number": "Sing", "Variant": "Short"}
    ]


def test_comparative_with_and_without_its_prefix() -> None:
    head = ru_forms.headline(
        [
            {"form": "(по)бо́льше", "tags": ["comparative"]},
            {"form": "бо́льший", "tags": ["comparative"]},
        ]
    )
    assert [f["form"] for f in ru_forms.comparatives(head)] == ["больше", "побольше"]


def test_numeral_has_a_gender_in_every_case_and_no_number() -> None:
    rows = noun(
        ("два", "masculine neuter nominative"),
        ("две", "feminine nominative"),
        ("двух", "genitive"),
        ("две", "accusative feminine"),
    )
    forms = list(ru_forms.declined(rows, "NUM", None, ()))
    assert feats_of(forms, "два") == [
        {"Case": "Nom", "Gender": "Masc"},
        {"Case": "Nom", "Gender": "Neut"},
    ]
    assert [f["feats"].get("Gender") for f in forms if f["form"] == "двух"] == [
        "Masc",
        "Fem",
        "Neut",
    ]
    assert [f["feats"].get("Animacy") for f in forms if f["feats"].get("Case") == "Acc"] == [
        "Anim",
        "Inan",
    ]


DELAT: list[KaikkiForm] = [
    {"form": "imperfective transitive", "tags": ["table-tags"]},
    {"form": "де́лать", "tags": ["imperfective", "infinitive"]},
    {"form": "де́лающий", "tags": ["active", "participle", "present"]},
    {"form": "де́ланный", "tags": ["participle", "passive", "past"]},
    {"form": "де́лая", "tags": ["adverbial", "participle", "present"]},
    {"form": "де́лаю", "tags": ["first-person", "present", "singular"]},
    {"form": "бу́ду де́лать", "tags": ["first-person", "future", "singular"]},
    {"form": "де́лай", "tags": ["imperative", "second-person", "singular"]},
    {"form": "де́лал", "tags": ["masculine", "past", "singular"]},
    {"form": "де́лали", "tags": ["masculine", "past", "plural"]},
    {"form": "де́лали", "tags": ["feminine", "past", "plural"]},
]


def conjugated(word: str, kaikki_forms: list[KaikkiForm]) -> list[Form]:
    rows = ru_forms.table(kaikki_forms)
    return list(ru_forms.conjugated(word, rows, transitive=ru_forms.transitive(kaikki_forms)))


def test_verb_forms_have_syntagrus_features() -> None:
    forms = conjugated("делать", DELAT)
    assert feats_of(forms, "делать") == [{"Aspect": "Imp", "VerbForm": "Inf", "Voice": "Act"}]
    assert feats_of(forms, "делаю") == [
        {
            "Aspect": "Imp",
            "Mood": "Ind",
            "Number": "Sing",
            "Person": "1",
            "Tense": "Pres",
            "VerbForm": "Fin",
            "Voice": "Act",
        }
    ]
    assert feats_of(forms, "делал")[0].get("Gender") == "Masc"
    assert feats_of(forms, "делая")[0].get("VerbForm") == "Conv"
    assert feats_of(forms, "делай")[0].get("Mood") == "Imp"
    # One plural, without a gender, though the table lists it under each
    assert [f["feats"].get("Gender") for f in forms if f["form"] == "делали"] == [None, None]


def test_participle_declines_with_its_stress_in_place() -> None:
    forms = conjugated("делать", DELAT)
    genitive = [f for f in forms if f["form"] == "делающего" and f["feats"].get("Case") == "Gen"]
    assert [f["feats"].get("Gender") for f in genitive] == ["Masc", "Neut"]
    assert genitive[0].get("marked") == "де́лающего"
    assert genitive[0]["feats"].get("VerbForm") == "Part"
    assert texts(forms, Variant="Short") == ["делан", "делана", "делано", "деланы"]
    # взя́тый, взята́: the feminine's stress isn't the long form's for every verb
    assert [f.get("marked") for f in forms if f["feats"].get("Variant") == "Short"] == [
        "де́лан",
        None,
        "де́лано",
        "де́ланы",
    ]


def test_short_participle_in_yo_is_stressed_on_its_ending() -> None:
    forms = list(
        ru_forms.participle_forms(
            ru_forms.Word("решённый", "решённый"), {"VerbForm": "Part", "Voice": "Pass"}
        )
    )
    short = [(f["form"], f.get("marked")) for f in forms if f["feats"].get("Variant") == "Short"]
    assert short == [
        ("решён", None),
        ("решена", "решена́"),
        ("решено", "решено́"),
        ("решены", "решены́"),
    ]


def test_transitive_imperfective_has_a_passive_in_sya() -> None:
    forms = conjugated("делать", DELAT)
    assert (
        texts(forms, Voice="Pass", VerbForm="Fin")
        == ["делаюсь", "делайся", "делался"] + ["делались"] * 2
    )
    assert "делающегося" in texts(forms, Voice="Pass", VerbForm="Part")


def test_reflexive_verb_is_middle_and_has_no_passive() -> None:
    forms = conjugated(
        "бояться",
        [
            {"form": "imperfective", "tags": ["table-tags"]},
            {"form": "боя́ться", "tags": ["imperfective", "infinitive"]},
            {"form": "боя́щийся", "tags": ["active", "participle", "present"]},
        ],
    )
    assert {f["feats"].get("Voice") for f in forms} == {"Mid"}
    assert "боящаяся" in [f["form"] for f in forms]


def test_perfective_has_no_passive() -> None:
    forms = conjugated(
        "сделать",
        [
            {"form": "perfective transitive", "tags": ["table-tags"]},
            {"form": "сде́лать", "tags": ["infinitive", "perfective"]},
            {"form": "сде́лаю", "tags": ["first-person", "future", "singular"]},
        ],
    )
    assert texts(forms, Voice="Pass") == []
    assert feats_of(forms, "сделаю")[0].get("Tense") == "Fut"


def test_stat_is_active_and_middle() -> None:
    forms = conjugated(
        "стать",
        [
            {"form": "perfective intransitive", "tags": ["table-tags"]},
            {"form": "ста́ть", "tags": ["infinitive", "perfective"]},
        ],
    )
    assert [f["feats"].get("Voice") for f in forms] == ["Act", "Mid"]


def entry(word: str, pos: str, forms: list[KaikkiForm] | None = None) -> KaikkiEntry:
    return {
        "word": word,
        "pos": pos,
        "forms": forms or [],
        "sounds": [{"ipa": "[x]"}, {"ipa": "[y]", "tags": ["dialectal"]}],
        "senses": [{"glosses": ["a gloss"]}],
    }


def test_entry_is_keyed_without_yo_and_keeps_its_spelling() -> None:
    source = lexicon_ru.Source()
    keyed, spoken = source.entries(entry("ещё", "adv"))
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.lemma == "еще"
    assert converted.canonical == "ещё"
    assert source.convert(spoken) is None


def test_word_with_yo_is_pronounced_under_both_spellings() -> None:
    source = lexicon_ru.Source()
    said = [source.pronounce(e) for e in source.entries(entry("ещё", "adv"))]
    assert [(s.word, s.pronunciations) for s in said if s is not None] == [
        ("еще", [{"ipa": "[x]"}]),
        ("ещё", [{"ipa": "[x]"}]),
    ]


def test_canonical_is_the_stressed_spelling() -> None:
    source = lexicon_ru.Source()
    (keyed,) = source.entries(
        entry("собака", "noun", [{"form": "соба́ка", "tags": ["animate", "canonical", "feminine"]}])
    )
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.canonical == "соба́ка"
    assert converted.senses[0].get("when") == [{"Gender": "Fem"}]


def test_canonical_like_the_lemma_adds_nothing() -> None:
    source = lexicon_ru.Source()
    (keyed,) = source.entries(entry("я", "pron"))
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.canonical is None


def test_syntagrus_determiners_are_det() -> None:
    source = lexicon_ru.Source()
    converted = [
        source.convert(e)
        for word, pos in (("этот", "pron"), ("многий", "adj"), ("один", "num"), ("кто", "pron"))
        for e in source.entries(entry(word, pos))
    ]
    assert [c.upos for c in converted if c is not None] == [
        ("DET",),
        ("DET",),
        ("NUM", "DET"),
        ("PRON",),
    ]


def test_personal_pronoun_has_its_own_forms() -> None:
    source = lexicon_ru.Source()
    shared_table: list[KaikkiForm] = [
        TABLE,
        {"form": "я", "tags": ["first-person", "nominative", "personal", "pronoun"]},
        {"form": "ты", "tags": ["nominative", "personal", "pronoun", "second-person"]},
    ]
    (keyed,) = source.entries(entry("она", "pron", shared_table))
    converted = source.convert(keyed)
    assert converted is not None
    forms = converted.paradigms[0]["forms"]
    assert texts(forms, Case="Acc") == ["её", "неё"]
    assert feats_of(forms, "она") == [
        {"Case": "Nom", "Gender": "Fem", "Number": "Sing", "Person": "3"}
    ]


def test_aspect_partner_is_a_lemma_key() -> None:
    source = lexicon_ru.Source()
    (keyed,) = source.entries(
        entry(
            "идти",
            "verb",
            [
                {"form": "идти́", "tags": ["canonical", "imperfective"]},
                {"form": "пойти́", "tags": ["perfective"]},
            ],
        )
    )
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.relations == [{"kind": "aspect-partner", "lemma": "пойти", "aspect": "Perf"}]


def test_another_spelling_of_the_same_key_is_no_relation() -> None:
    source = lexicon_ru.Source()
    alternative = entry("еще", "adv")
    alternative["senses"] = [
        {
            "glosses": ["Alternative spelling of ещё"],
            "tags": ["alt-of"],
            "alt_of": [{"word": "ещё"}],
        }
    ]
    (keyed,) = source.entries(alternative)
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.relations == []


def test_passive_keeps_its_stress() -> None:
    forms = conjugated("делать", DELAT)
    assert [f.get("marked") for f in forms if f["form"] == "делаюсь"] == ["де́лаюсь"]


def test_first_of_two_stresses_is_canonical() -> None:
    source = lexicon_ru.Source()
    (keyed,) = source.entries(
        entry(
            "Айова",
            "name",
            [
                {"form": "Айо́ва", "tags": ["canonical", "feminine", "inanimate"]},
                {"form": "А́йова", "tags": ["canonical", "feminine", "inanimate"]},
            ],
        )
    )
    converted = source.convert(keyed)
    assert converted is not None
    assert converted.canonical == "Айо́ва"
