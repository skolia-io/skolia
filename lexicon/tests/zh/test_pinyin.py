import pytest

from skolia_lexicon.lang.pinyin import Method, Split, han_characters, split


@pytest.mark.parametrize(
    ("word", "pinyin", "ipa_syllables", "expected"),
    [
        ("学习", "xuéxí", 2, Split(["xué", "xí"], "inventory")),
        ("中国", "Zhōngguó", 2, Split(["Zhōng", "guó"], "inventory")),
        ("了", "le", 1, Split(["le"], "given")),
        ("西安", "Xī'ān", 2, Split(["Xī", "ān"], "given")),
        ("先", "xiān", 1, Split(["xiān"], "given")),
        ("先", "xian", 2, Split(["xian"], "given")),
        ("西安", "Xīān", 2, Split(["Xī", "ān"], "inventory")),
        ("一点儿", "yīdiǎnr", 2, Split(["yī", "diǎnr"], "inventory")),
        ("漂亮", "piàoliang", 2, Split(["piào", "liang"], "inventory")),
        ("女儿", "nǚ'ér", 2, Split(["nǚ", "ér"], "given")),
        ("一心一意", "yīxīnyīyì", 4, Split(["yī", "xīn", "yī", "yì"], "inventory")),
        ("您好", "nín hǎo", 2, Split(["nín", "hǎo"], "given")),
        ("一点", "yī-diǎn", 2, Split(["yī", "diǎn"], "given")),
        ("卡拉OK", "kǎlā'ōukēi", 4, Split(["kǎ", "lā", "ōu", "kēi"], "inventory")),
        ("欸", "ê̄", 1, Split(["ê̄"], "given")),
        ("连……都……", "lián...dōu...", 2, Split(["lián", "dōu"], "given")),
    ],
)
def test_split(word: str, pinyin: str, ipa_syllables: int, expected: Split) -> None:
    assert split(pinyin, ipa_syllables, han_characters(word)) == expected


@pytest.mark.parametrize(
    ("pinyin", "ipa_syllables", "characters", "syllables", "method"),
    [
        # Without apostrophes, every split of aoao has a syllable after the first that
        # starts with a vowel: the IPA decides, then the characters, then the longest first
        ("aoao", 2, 9, ["ao", "ao"], "ipa"),
        ("aoao", 9, 4, ["a", "o", "a", "o"], "characters"),
        ("aoao", 3, 3, ["ao", "a", "o"], "longest"),
    ],
)
def test_ambiguous_split(
    pinyin: str, ipa_syllables: int, characters: int, syllables: list[str], method: Method
) -> None:
    assert split(pinyin, ipa_syllables, characters) == Split(syllables, method)


@pytest.mark.parametrize("pinyin", ["kǎlā-OK", "3D dǎyìn", "B-chāo", "pūn̄g", "áim", ""])
def test_unsplittable(pinyin: str) -> None:
    assert split(pinyin, 2, 2) is None


def test_han_characters() -> None:
    assert [han_characters(w) for w in ["学习", "卡拉OK", "一点儿", "\u3007"]] == [2, 2, 3, 1]
