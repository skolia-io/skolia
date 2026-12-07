"""Stanza backend: https://stanfordnlp.github.io/stanza/"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from importlib.metadata import version
from typing import TYPE_CHECKING, Protocol, TypedDict

from .. import ud
from ..parsed import ParsedSentence, ParsedToken, ParsedWord, align

if TYPE_CHECKING:
    from stanza.models.common.doc import Document, Sentence, Token, Word

# tokenize: split into sentences and tokens; mwt: split fused words (zrobiłem -> zrobił + em),
# for languages that have them; pos: UPOS + XPOS + features; lemma: dictionary form;
# depparse: head + deprel
MWT = "mwt"
PROCESSORS = ("tokenize", MWT, "pos", "lemma", "depparse")

# Stanza numbers words in a sentence from 1 and uses head 0 for the root
ROOT_HEAD = 0
# What Stanza puts for the text and lemma of a token it won't read, e.g. a long URL
UNKNOWN = "<UNK>"


class StanzaParser:
    """package picks a model set from Stanza's resources.json, e.g. "default",
    "default_accurate" (transformer-based) or "lfg" (trained on another treebank).
    batch_words: how many words the tagger and the parser take at once; None for Stanza's
    5000, which puts a whole 20,000-character text through a transformer in one batch.
    mwt: whether the language has fused words to split; Stanza has no mwt model for some
    (zh-hans, ru) and refuses to load the pipeline if asked for one.
    deprels: relations a model learnt from its treebank's mistakes, to the ones meant."""

    def __init__(
        self,
        lang: str,
        package: str,
        batch_words: int | None = None,
        *,
        mwt: bool = True,
        deprels: Mapping[str, str] | None = None,
    ) -> None:
        import stanza

        self._package = package
        self._deprels = deprels or {}
        processors = ",".join(p for p in PROCESSORS if mwt or p != MWT)
        # Models already in STANZA_RESOURCES_DIR (the image has them) are used as they
        # are: by default Stanza fetches resources.json from GitHub on every start
        self._nlp = stanza.Pipeline(
            lang,
            package=package,
            processors=processors,
            logging_level="WARN",
            download_method=stanza.DownloadMethod.REUSE_RESOURCES,
            **batch_options(batch_words),
        )

    @property
    def name(self) -> str:
        return f"stanza-{version('stanza')}:{self._package}"

    def __call__(self, text: str) -> list[ParsedSentence]:
        return convert(self._nlp(text), self._deprels)


class Segmenter(Protocol):
    """Splits each sentence into words, for a parser to tag and parse."""

    @property
    def name(self) -> str: ...

    def __call__(self, sentences: Sequence[str]) -> list[list[str]]: ...


class SegmentedStanzaParser:
    """Stanza with another segmenter's words: Stanza splits the sentences, segmenter splits
    each one's words, and Stanza tags and parses those words. package and batch_words are
    StanzaParser's. No fused words: the segmenter's words are the words."""

    def __init__(
        self, lang: str, package: str, segmenter: Segmenter, batch_words: int | None = None
    ) -> None:
        import stanza

        self._package = package
        self._segmenter = segmenter
        self._sentences = stanza.Pipeline(
            lang,
            package=package,
            processors="tokenize",
            logging_level="WARN",
            download_method=stanza.DownloadMethod.REUSE_RESOURCES,
        )
        self._nlp = stanza.Pipeline(
            lang,
            package=package,
            processors=",".join(p for p in PROCESSORS if p != MWT),
            tokenize_pretokenized=True,
            logging_level="WARN",
            download_method=stanza.DownloadMethod.REUSE_RESOURCES,
            **batch_options(batch_words),
        )

    @property
    def name(self) -> str:
        return f"{self._segmenter.name}+stanza-{version('stanza')}:{self._package}"

    def __call__(self, text: str) -> list[ParsedSentence]:
        spans = [
            (s.tokens[0].start_char, s.tokens[-1].end_char) for s in self._sentences(text).sentences
        ]
        words = self._segmenter([text[start:end] for start, end in spans])
        kept = [(start, ws) for (start, _), ws in zip(spans, words, strict=True) if ws]
        doc = self._nlp([ws for _, ws in kept])
        return [
            convert_segmented(text, start, ws, sentence)
            for (start, ws), sentence in zip(kept, doc.sentences, strict=True)
        ]


class BatchOptions(TypedDict, total=False):
    pos_batch_size: int
    pos_batch_maximum_tokens: int
    depparse_batch_size: int


def batch_options(batch_words: int | None) -> BatchOptions:
    """The tagger's pos_batch_size counts sentences; its word cap is batch_maximum_tokens.
    The parser's depparse_batch_size counts words."""
    if batch_words is None:
        return {}
    return {
        "pos_batch_size": batch_words,
        "pos_batch_maximum_tokens": batch_words,
        "depparse_batch_size": batch_words,
    }


def convert_word(word: Word, deprels: Mapping[str, str], surface: str | None = None) -> ParsedWord:
    """surface: the source text of a one-word token, which Stanza's word text can lack
    (UNKNOWN for a very long token, such as a URL)."""
    deprel = word.deprel
    return ParsedWord(
        text=surface if surface is not None else word.text,
        lemma=None if word.lemma == UNKNOWN else word.lemma,
        upos=ud.parse_upos(word.upos),
        xpos=word.xpos,
        feats=ud.parse_feats(word.feats),
        head=None if word.head in (None, ROOT_HEAD) else word.head - 1,
        deprel=ud.parse_deprel(None if deprel is None else deprels.get(deprel, deprel)),
    )


def convert(doc: Document, deprels: Mapping[str, str]) -> list[ParsedSentence]:
    return [
        ParsedSentence(tuple(convert_token(doc.text, tok, deprels) for tok in sent.tokens))
        for sent in doc.sentences
    ]


def convert_segmented(
    text: str, start: int, words: Sequence[str], sentence: Sentence
) -> ParsedSentence:
    """A sentence Stanza tagged and parsed from another segmenter's words, which start at
    start in text: one word a token, with its offsets found in text."""
    spans = align(text, words, start)
    return ParsedSentence(
        tuple(
            ParsedToken(text[s:e], s, e, (convert_word(w, {}, text[s:e]),))
            for w, (s, e) in zip(sentence.words, spans, strict=True)
        )
    )


def convert_token(text: str, tok: Token, deprels: Mapping[str, str]) -> ParsedToken:
    surface = text[tok.start_char : tok.end_char]
    if len(tok.words) == 1:
        words = (convert_word(tok.words[0], deprels, surface),)
    else:
        words = tuple(convert_word(w, deprels) for w in tok.words)
    return ParsedToken(text=surface, start=tok.start_char, end=tok.end_char, words=words)
