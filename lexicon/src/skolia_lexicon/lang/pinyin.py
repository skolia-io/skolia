"""Splitting a reading in tone-marked Hanyu Pinyin into its syllables: xuéxí -> xué, xí."""

import itertools
import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from functools import cache
from typing import Literal

# Every toneless Standard Mandarin syllable, ü written as such after l and n, and some
# Wiktionary gives loans and dialect words (biáng, duāng, sēi)
_SYLLABLES = """
a ai an ang ao
ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu
ca cai can cang cao ce cen ceng ci cong cou cu cuan cui cun cuo
cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo
da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo
e ei en eng er
fa fan fang fei fen feng fiao fo fou fu
ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo
ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo
ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun
ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo
la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun
luo lü lüe
ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu
na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan
nun nuo nü nüe
o ou
pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu
qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun
ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo
sa sai san sang sao se sen seng si song sou su suan sui sun suo
sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo
ta tai tan tang tao te tei teng ti tian tiao tie ting tong tou tu tuan tui tun tuo
wa wai wan wang wei wen weng wo wu
xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun
ya yai yan yang yao ye yi yin ying yo yong you yu yuan yue yun
za zai zan zang zao ze zei zen zeng zi zong zou zu zuan zui zun zuo
zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui
zhun zhuo
bia biang bong diang duang jio kiu mua nia pia pun sei wao
""".split()  # noqa: SIM905 (a table, as pinyin charts set it out)

SYLLABLES = frozenset(_SYLLABLES + [s + "r" for s in _SYLLABLES if s != "er"])
"""With erhua's -r on the syllable before: diǎnr."""
INTERJECTIONS = frozenset({"ê", "m", "n", "ng", "hm", "hng"})
"""Syllables only on their own, between separators: ń, ê̄. Inside a word, n or ng
would end the syllable before (pūn would be pū, n)."""
LONGEST = max(map(len, SYLLABLES))

SEPARATORS = re.compile(r"[\s'’\-.…]+")  # noqa: RUF001 (both apostrophes)
TONE_MARKS = frozenset("\u0304\u0301\u030c\u0300")
"""Combining macron, acute, caron and grave: tones 1 to 4. The neutral tone has none."""
DIAERESIS, CIRCUMFLEX = "\u0308", "\u0302"
HAN = ("CJK UNIFIED IDEOGRAPH", "CJK COMPATIBILITY IDEOGRAPH")

type Method = Literal["given", "inventory", "ipa", "characters", "longest"]
"""How a reading's syllables were found: the separators Wiktionary wrote give each one
(Xī'ān, or a single syllable); the inventory allows only one split; of several, the only
one with as many syllables as the paired IPA, or as the word has characters; or none
decides it and it's the split that takes the longest syllables first."""


@dataclass(frozen=True)
class Split:
    syllables: list[str]
    method: Method


@dataclass(frozen=True)
class _Letter:
    text: str
    """As written: Z, ǚ, ê̄."""
    base: str
    """Lower case without the tone: z, ü, ê."""
    toned: bool


def split(pinyin: str, ipa_syllables: int, characters: int) -> Split | None:
    """The reading's syllables, in order and as written (Zhōng, guó), or None if it isn't
    pinyin syllables: MP3, kǎlā-OK. A syllable after another starts with a, o or e only
    after an apostrophe (Xī'ān), and has at most one tone mark (so xīān is two);
    ambiguities left are settled by the paired IPA's syllable count, then the word's
    characters."""
    chunks = [c for c in SEPARATORS.split(unicodedata.normalize("NFC", pinyin)) if c]
    letters = [_letters(chunk) for chunk in chunks]
    if not chunks or any(chunk is None for chunk in letters):
        return None
    per_chunk = [_splits(tuple(chunk)) for chunk in letters if chunk is not None]
    if not all(per_chunk):
        return None
    candidates = [
        [syllable for chunk in combination for syllable in chunk]
        for combination in itertools.product(*per_chunk)
    ]
    if len(candidates) == 1:
        method: Method = "given" if all(len(c[0]) == 1 for c in per_chunk) else "inventory"
        return Split(candidates[0], method)
    deciders: tuple[tuple[int, Method], ...] = ((ipa_syllables, "ipa"), (characters, "characters"))
    for count, method in deciders:
        matching = [c for c in candidates if len(c) == count]
        if len(matching) == 1:
            return Split(matching[0], method)
        candidates = matching or candidates
    return Split(max(candidates, key=lambda c: [len(s) for s in c]), "longest")


def _letters(chunk: str) -> list[_Letter] | None:
    """Each letter with its combining marks, or None if the chunk has something else."""
    clusters: list[str] = []
    for char in chunk:
        if unicodedata.combining(char) and clusters:
            clusters[-1] += char
        else:
            clusters.append(char)
    letters: list[_Letter] = []
    for cluster in clusters:
        letter, *marks = unicodedata.normalize("NFD", cluster)
        base = letter.lower()
        if not "a" <= base <= "z":
            return None
        for mark in marks:
            if mark == DIAERESIS and base == "u":
                base = "ü"
            elif mark == CIRCUMFLEX and base == "e":
                base = "ê"
            elif mark not in TONE_MARKS:
                return None
        letters.append(_Letter(cluster, base, any(m in TONE_MARKS for m in marks)))
    return letters


@cache
def _splits(letters: tuple[_Letter, ...]) -> list[list[str]]:
    """Every way to read the letters as syllables. If some start no syllable but the
    first with a, o or e, as pinyin's apostrophe rule has it, only those."""
    if "".join(x.base for x in letters) in INTERJECTIONS and sum(x.toned for x in letters) <= 1:
        return [["".join(x.text for x in letters)]]
    every = _all_splits(letters, 0)
    proper = [s for s in every if not any(_vowel_initial(x) for x in s[1:])]
    return proper or every


def _all_splits(letters: Sequence[_Letter], start: int) -> list[list[str]]:
    if start == len(letters):
        return [[]]
    found: list[list[str]] = []
    for end in range(start + 1, min(len(letters), start + LONGEST) + 1):
        syllable = letters[start:end]
        if "".join(x.base for x in syllable) not in SYLLABLES:
            continue
        if sum(x.toned for x in syllable) > 1:
            continue
        text = "".join(x.text for x in syllable)
        found += [[text, *rest] for rest in _all_splits(letters, end)]
    return found


def _vowel_initial(syllable: str) -> bool:
    return unicodedata.normalize("NFD", syllable)[0].lower() in "aoe"


def han_characters(word: str) -> int:
    """How many of the word's characters are Han ideographs: 卡拉OK has 2."""
    return sum(c == "\u3007" or unicodedata.name(c, "").startswith(HAN) for c in word)
