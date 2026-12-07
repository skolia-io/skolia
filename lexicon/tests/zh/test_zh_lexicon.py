import json
from pathlib import Path

import pytest

from skolia_lexicon import build
from skolia_lexicon.kaikki import KaikkiEntry, KaikkiSound
from skolia_lexicon.lang import zh as lexicon_zh

DATA = Path(__file__).resolve().parents[1] / "fixtures" / "zh"


@pytest.fixture(scope="module")
def source() -> lexicon_zh.Source:
    return lexicon_zh.Source(DATA / lexicon_zh.CEDICT_FILE, DATA / lexicon_zh.UNIHAN_FILE)


def pinyin(text: str, *tags: str, raw: list[str] | None = None) -> KaikkiSound:
    sound: KaikkiSound = {
        "zh_pron": text,
        "tags": ["Mandarin", "Standard-Chinese", *tags, "Pinyin"],
    }
    if raw is not None:
        sound["raw_tags"] = raw
    return sound


def ipa(text: str, *tags: str, raw: list[str] | None = None) -> KaikkiSound:
    sound: KaikkiSound = {
        "ipa": text,
        "tags": ["Mandarin", "Standard-Chinese", *tags, "Sinological-IPA"],
    }
    if raw is not None:
        sound["raw_tags"] = raw
    return sound


def redirect(word: str, *targets: str) -> KaikkiEntry:
    entry: KaikkiEntry = {"word": word, "pos": "soft-redirect", "senses": [{"tags": ["no-gloss"]}]}
    return entry | {"redirects": list(targets)}  # pyright: ignore[reportReturnType]


def character(word: str, *glosses: str, sounds: list[KaikkiSound] | None = None) -> KaikkiEntry:
    return {
        "word": word,
        "pos": "character",
        "senses": [{"glosses": [gloss]} for gloss in glosses],
        "sounds": sounds or [],
    }


XUE = character("學", "to learn; to study", sounds=[pinyin("xué"), ipa("/ɕy̯ɛ³⁵/")])
BEI = character("孛", "comet", sounds=[pinyin("bèi"), ipa("/peɪ̯⁵¹/")])
HAI = character("還", "still; yet", "to return", sounds=[pinyin("hái"), ipa("/xaɪ̯³⁵/")])
WU = character("塢", "low-lying area", sounds=[pinyin("wù"), ipa("/u⁵¹/")])
FU = character("浮", "to float", sounds=[pinyin("fú"), ipa("/fu³⁵/")])
HOU_QUEEN = character("后", "queen; empress", sounds=[pinyin("hòu"), ipa("/xoʊ̯⁵¹/")])
HOU_BEHIND = character("後", "behind; back", sounds=[pinyin("hòu"), ipa("/xoʊ̯⁵¹/")])


def lexicon(source: lexicon_zh.Source, *entries: KaikkiEntry) -> dict[str, list[str]]:
    """Each simplified word's glosses as its NOUN entry has them, from the entries in
    the extract's order."""
    converted = [
        found
        for entry in entries
        for spelled in source.entries(entry)
        if (found := source.convert(spelled)) is not None
    ]
    merged = build.merge(converted)
    return {
        lemma: [s["gloss"] for s in m.senses]
        for (lemma, upos), m in merged.items()
        if upos == "NOUN"
    }


def test_a_soft_redirect_gives_way_to_the_traditional_entry(source: lexicon_zh.Source) -> None:
    xuexi: KaikkiEntry = {
        "word": "學習",
        "pos": "verb",
        "forms": [
            {"form": "学习", "tags": ["Simplified-Chinese"]},
            {"form": "斈習", "tags": ["alternative", "Simplified-Chinese"]},
        ],
        "senses": [
            {
                "glosses": ["to study; to learn"],
                "examples": [
                    {
                        "text": "刻苦學習",
                        "english": "to study hard",
                        "tags": ["Traditional-Chinese"],
                    },
                    {
                        "text": "刻苦学习",
                        "english": "to study hard",
                        "tags": ["Simplified-Chinese"],
                    },
                ],
            }
        ],
    }
    assert source.entries(redirect("学习", "學習")) == []
    assert [e.get("word") for e in source.entries(xuexi)] == ["学习"]
    converted = source.convert(source.entries(xuexi)[0])
    assert converted is not None
    assert (converted.lemma, converted.upos) == ("学习", ("VERB", "AUX"))
    assert converted.senses[0].get("examples") == [
        {"text": "刻苦学习", "translation": "to study hard"}
    ]


def test_a_wrong_redirect_is_not_followed(source: lexicon_zh.Source) -> None:
    """还 redirects to 塢 and 浮; CC-CEDICT pairs it with 還."""
    found = lexicon(source, redirect("还", "塢", "浮"), WU, FU, HAI)
    assert found["还"] == ["still; yet", "to return"]
    assert found["坞"] == ["low-lying area"]
    assert found["浮"] == ["to float"]


def test_a_word_has_its_own_senses_and_its_traditional_spellings(
    source: lexicon_zh.Source,
) -> None:
    """后 is a word (queen) and the simplified spelling of 後 (behind)."""
    found = lexicon(source, HOU_QUEEN, redirect("后", "後"), HOU_BEHIND)
    assert found == {"后": ["queen; empress", "behind; back"]}


def test_of_several_redirects_only_the_paired_one_counts(source: lexicon_zh.Source) -> None:
    """学 redirects to 學 and 孛; only 學 is its traditional spelling."""
    found = lexicon(source, redirect("学", "學", "孛"), XUE, BEI)
    assert found == {"学": ["to learn; to study"], "孛": ["comet"]}


def test_a_traditional_word_cedict_lacks_is_not_filed_under_itself(
    source: lexicon_zh.Source,
) -> None:
    unknown = character("學學", "made up")
    assert source.spellings(unknown) == []
    assert source.spellings(character("咖", "coffee")) == ["咖"]


def test_a_character_is_filed_under_every_upos_it_may_have(source: lexicon_zh.Source) -> None:
    converted = source.convert(source.entries(XUE)[0])
    assert converted is not None
    assert converted.upos == lexicon_zh.CHARACTER_UPOS


def test_only_mandarin_senses_are_kept(source: lexicon_zh.Source) -> None:
    ma: KaikkiEntry = {
        "word": "嗎",
        "pos": "character",
        "senses": [
            {"glosses": ["Final interrogative particle"]},
            {"glosses": ["Final interrogative particle"], "tags": ["Cantonese"]},
            {"glosses": ["what"], "tags": ["Mandarin", "colloquial"]},
            {"glosses": ["to scold"], "tags": ["Mandarin", "Sichuanese"]},
            {"glosses": ["sunken"], "tags": ["Hainanese", "Leizhou-Min"]},
        ],
    }
    converted = source.convert(ma)
    assert converted is not None
    assert [(s["gloss"], s["tags"]) for s in converted.senses] == [
        ("Final interrogative particle", []),
        ("what", ["colloquial"]),
    ]
    cantonese = character("冇", "not have")
    cantonese["senses"] = [{"glosses": ["not have"], "tags": ["Cantonese"]}]
    assert source.convert(cantonese) is None


def test_standard_mainland_readings_with_their_ipa() -> None:
    sounds: list[KaikkiSound] = [
        {"zh_pron": "xué", "tags": ["Mandarin", "Standard", "Pinyin"]},
        {"zh_pron": "xuo²", "tags": ["Mandarin", "Chengdu", "Sichuanese", "Pinyin"]},
        pinyin("xué", "literary", "Mainland-China", "standard", "Taiwan"),
        {"zh_pron": "ㄒㄩㄝˊ", "tags": ["Mandarin", "Standard-Chinese", "Bopomofo"]},
        ipa("/ɕy̯ɛ³⁵/", "literary", "Mainland-China", "standard", "Taiwan"),
        pinyin("xiáo", "colloquial", raw=["rare or dialectal variant"]),
        ipa("/ɕi̯ɑʊ̯³⁵/", "colloquial", raw=["rare or dialectal variant"]),
        pinyin("xuér", "Erhua"),
        ipa("/ɕɥɛɻ³⁵/", "Erhua"),
        pinyin("xuè", "Taiwan"),
        ipa("/ɕy̯ɛ⁵¹/", "Taiwan"),
        pinyin("xiào"),
        ipa("/ɕi̯ɑʊ̯⁵¹/"),
        pinyin("xué"),
        ipa("/ɕy̯ɛ³⁵/"),
        {"ipa": "/ɕyo²¹/", "tags": ["Mandarin", "Chengdu", "Sinological-IPA"]},
    ]
    assert lexicon_zh.pronunciations(sounds, "學") == [
        {"ipa": "/ɕy̯ɛ³⁵/", "pinyin": ["xué"]},
        {"ipa": "/ɕi̯ɑʊ̯⁵¹/", "pinyin": ["xiào"]},
    ]


def test_taiwans_variant_is_the_mainlands_standard() -> None:
    sounds = [
        pinyin("piàoliang", "Mainland-China", "standard", "Taiwan", "variant"),
        ipa("/pʰi̯ɑʊ̯⁵¹ li̯ɑŋ¹/", "Mainland-China", "standard", "Taiwan", "variant"),
        pinyin("piàoliàng", "Taiwan", "standard"),
        ipa("/pʰi̯ɑʊ̯⁵¹⁻⁵³ li̯ɑŋ⁵¹/", "Taiwan", "standard"),
        pinyin("piāoliang", "Mainland-China", "variant"),
        ipa("/pʰi̯ɑʊ̯⁵⁵ li̯ɑŋ¹/", "Mainland-China", "variant"),
    ]
    assert lexicon_zh.pronunciations(sounds, "漂亮") == [
        {"ipa": "/pʰi̯ɑʊ̯⁵¹ li̯ɑŋ¹/", "pinyin": ["piào", "liang"]}
    ]


def test_a_reading_without_its_ipa_is_left_out() -> None:
    assert lexicon_zh.pronunciations([pinyin("le"), pinyin("liǎo"), ipa("/li̯ɑʊ̯²¹⁴/")], "了") == [
        {"ipa": "/li̯ɑʊ̯²¹⁴/", "pinyin": ["liǎo"]}
    ]


def test_a_reading_keeps_its_ipa_past_readings_that_arent_standard() -> None:
    sounds = [
        pinyin("méiyǒu"),
        pinyin("méiyou", "toneless-final-syllable-variant"),
        ipa("/meɪ̯³⁵ joʊ̯²¹⁴⁻²¹⁽⁴⁾/"),
        ipa("/meɪ̯³⁵ joʊ̯³/"),
    ]
    assert lexicon_zh.pronunciations(sounds, "没有") == [
        {"ipa": "/meɪ̯³⁵ joʊ̯²¹⁴⁻²¹⁽⁴⁾/", "pinyin": ["méi", "yǒu"]}
    ]
    sounds = [
        pinyin("guò"),
        pinyin("guo", "toneless-final-syllable-variant"),
        ipa("/ku̯ɔ⁵¹/"),
        ipa("/g̊u̯ɔ/"),
        pinyin("Guō"),
        ipa("/ku̯ɔ⁵⁵/"),
    ]
    assert lexicon_zh.pronunciations(sounds, "过") == [
        {"ipa": "/ku̯ɔ⁵¹/", "pinyin": ["guò"]},
        {"ipa": "/ku̯ɔ⁵⁵/", "pinyin": ["Guō"]},
    ]


def test_a_reading_whose_pinyin_isnt_syllables_is_left_out() -> None:
    sounds = [
        pinyin("kǎlā-OK"),
        ipa("/kʰä²¹⁴⁻²¹ lä⁵⁵ ˀoʊ̯⁵⁵ kʰeɪ̯⁵¹/"),
        pinyin("kǎlā'ōukēi"),
        ipa("/kʰä²¹⁴⁻²¹ lä⁵⁵ ˀoʊ̯⁵⁵ kʰeɪ̯⁵⁵/"),
    ]
    assert lexicon_zh.pronunciations(sounds, "卡拉OK") == [
        {"ipa": "/kʰä²¹⁴⁻²¹ lä⁵⁵ ˀoʊ̯⁵⁵ kʰeɪ̯⁵⁵/", "pinyin": ["kǎ", "lā", "ōu", "kēi"]}
    ]


def test_a_readings_phonetic_note_is_left_off() -> None:
    sounds = [pinyin("èrbǎiwǔ [Phonetic: èrbáiwǔ"), ipa("/ˀɤɻ⁵¹ paɪ̯²¹⁴⁻³⁵ u²¹⁴⁻²¹⁽⁴⁾/")]
    assert lexicon_zh.pronunciations(sounds, "二百五") == [
        {"ipa": "/ˀɤɻ⁵¹ paɪ̯²¹⁴⁻³⁵ u²¹⁴⁻²¹⁽⁴⁾/", "pinyin": ["èr", "bǎi", "wǔ"]}
    ]


def test_a_word_with_several_readings_keeps_each(source: lexicon_zh.Source) -> None:
    xing = character(
        "行",
        "to walk",
        "row; line",
        sounds=[pinyin("xíng"), ipa("/ɕiŋ³⁵/"), pinyin("háng"), ipa("/xɑŋ³⁵/")],
    )
    said = source.pronounce(xing)
    assert said is not None
    assert [p.get("pinyin") for p in said.pronunciations] == [["xíng"], ["háng"]]


def test_a_recording_of_another_word_is_left_out(source: lexicon_zh.Source) -> None:
    def recording(audio: str, *tags: str) -> KaikkiSound:
        return {"audio": audio, "mp3_url": f"https://example.org/{audio}.mp3", "tags": list(tags)}

    xuexi: KaikkiEntry = {
        "word": "学习",
        "pos": "verb",
        "sounds": [
            pinyin("xuéxí"),
            ipa("/ɕy̯ɛ³⁵ ɕi³⁵/"),
            recording("zh-xué.ogg", "Mandarin", "Standard"),
            recording("zh-xuéxí.ogg", "Mandarin", "Standard"),
            recording("LL-Q9186-x-學習.wav", "Cantonese", "Guangzhou"),
        ],
    }
    said = source.pronounce(xuexi)
    assert said is not None
    assert [r["audio"] for r in said.recordings] == ["zh-xuéxí.ogg"]


def readings(
    source: lexicon_zh.Source, tmp_path: Path, *entries: KaikkiEntry
) -> dict[str, list[str]]:
    """Each word's readings, as its NOUN entry has them, from an extract of the entries."""
    extract = tmp_path / "extract.jsonl"
    extract.write_text(
        "".join(json.dumps(entry, ensure_ascii=False) + "\n" for entry in entries),
        encoding="utf-8",
    )
    found = build.read(source, extract).pronunciations
    return {
        word: ["".join(p.get("pinyin", [])) for p in said]
        for (word, upos), said in found.items()
        if upos == "NOUN"
    }


def said(*readings: tuple[str, str]) -> list[KaikkiSound]:
    return [
        sound for text, transcription in readings for sound in (pinyin(text), ipa(transcription))
    ]


def test_a_characters_most_customary_reading_comes_first(
    source: lexicon_zh.Source, tmp_path: Path
) -> None:
    """Unihan's kMandarin: 的 de, 还 hái, 都 dōu; the rest keep Wiktionary's order."""
    de = character(
        "的",
        "possessive particle",
        sounds=said(("dì", "/ti⁵¹/"), ("dí", "/ti³⁵/"), ("de", "/tə¹/")),
    )
    huan = character(
        "還", "to return", "still", sounds=said(("huán", "/xu̯än³⁵/"), ("hái", "/xaɪ̯³⁵/"))
    )
    dou = character("都", "capital", "all", sounds=said(("dū", "/tu⁵⁵/"), ("dōu", "/toʊ̯⁵⁵/")))
    assert readings(source, tmp_path, de, huan, dou) == {
        "的": ["de", "dì", "dí"],
        "还": ["hái", "huán"],
        "都": ["dōu", "dū"],
    }


def test_a_particles_spoken_reading_comes_first(source: lexicon_zh.Source, tmp_path: Path) -> None:
    """SPOKEN_FIRST's neutral-tone particles go first whatever Unihan says."""
    de = character(
        "得", "to obtain", "complement particle", sounds=said(("dé", "/tɤ³⁵/"), ("de", "/tə¹/"))
    )
    a = character(
        "啊", "interjection", "sentence particle", sounds=said(("ā", "/ä⁵⁵/"), ("a", "/ä¹/"))
    )
    assert readings(source, tmp_path, de, a) == {"得": ["de", "dé"], "啊": ["a", "ā"]}


def test_the_customary_reading_comes_first_from_another_entry(
    source: lexicon_zh.Source, tmp_path: Path
) -> None:
    """着's readings are on two of its entries; zhe is on the second."""
    zhuo = character("着", "to wear", sounds=said(("zhuó", "/ʈ͡ʂu̯ɔ³⁵/"), ("zháo", "/ʈ͡ʂɑʊ̯³⁵/")))
    zhe = character("着", "progressive aspect particle", sounds=said(("zhe", "/ʈ͡ʂɤ¹/")))
    assert readings(source, tmp_path, zhuo, zhe) == {"着": ["zhe", "zhuó", "zháo"]}


def test_a_capitalised_reading_is_not_the_customary_one(
    source: lexicon_zh.Source, tmp_path: Path
) -> None:
    zhong = character(
        "中",
        "middle",
        sounds=said(("Zhōng", "/ʈ͡ʂʊŋ⁵⁵/"), ("zhòng", "/ʈ͡ʂʊŋ⁵¹/"), ("zhōng", "/ʈ͡ʂʊŋ⁵⁵/")),
    )
    assert readings(source, tmp_path, zhong) == {"中": ["zhōng", "Zhōng", "zhòng"]}


def test_readings_compare_in_nfc(source: lexicon_zh.Source, tmp_path: Path) -> None:
    decomposed = "do\u0304u"
    dou = character("都", "capital", "all", sounds=said(("dū", "/tu⁵⁵/"), (decomposed, "/toʊ̯⁵⁵/")))
    assert readings(source, tmp_path, dou) == {"都": ["dōu", "dū"]}


def test_without_unihans_reading_the_order_is_wiktionarys(
    source: lexicon_zh.Source, tmp_path: Path
) -> None:
    """嗧 has no kMandarin; 了's, le, isn't among its readings here."""
    jialun = character(
        "嗧", "gallon", sounds=said(("jiālún", "/t͡ɕi̯ä⁵⁵ lu̯ən³⁵/"), ("jiā", "/t͡ɕi̯ä⁵⁵/"))
    )
    liao = character("了", "to finish", sounds=said(("liǎo", "/li̯ɑʊ̯²¹⁴/"), ("liào", "/li̯ɑʊ̯⁵¹/")))
    assert readings(source, tmp_path, jialun, liao) == {
        "嗧": ["jiālún", "jiā"],
        "了": ["liǎo", "liào"],
    }
