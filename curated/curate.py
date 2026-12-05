#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["ruamel.yaml==0.19.1", "beautifulsoup4==4.14.3"]
# ///
"""Copies a text into curated/ as an inline curated file (api/src/curated-kinds.ts), so the
sync needs no network but the API's. One subcommand per source:
  curate.py wolnelektury <slug> <curated/pl/name.yaml> [--title TITLE] [--tag kind:value]...
    A work from Wolne Lektury, by the slug in its catalogue URL
    (wolnelektury.pl/katalog/lektura/<slug>/): its title (or --title), author, licence,
    catalogue page and text.
  curate.py globalstorybooks <story URL> <curated/<lang>/name.yaml> [--tag kind:value]...
    A Global Storybooks story, https://global-asp.github.io/storybooks-<site>/stories/<lang>/<id>/:
    its title, credits, licence and pages, each page a span with its narration as an audio
    annotation. Every language's site has the same markup, so the credits are found by their
    icons, not their localised headings.

The licence and tags are only checked for shape here; api/src/curated.test.ts checks every
file in curated/ against the licences and kinds the API knows."""

import argparse
import json
import logging
import re
import sys
import urllib.request
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict
from urllib.parse import urlparse

from bs4 import BeautifulSoup, Tag
from ruamel.yaml import YAML
from ruamel.yaml.comments import CommentedMap
from ruamel.yaml.mergevalue import MergeValue
from ruamel.yaml.scalarstring import LiteralScalarString, PlainScalarString

log = logging.getLogger("curate")

USER_AGENT = "skolia-curate"


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request) as response:
        return response.read().decode("utf-8")


def creative_commons_licence(url: str) -> str | None:
    """The licence a Creative Commons licence URL names, as the API spells it:
    https://creativecommons.org/licenses/by-nc/3.0/deed.zh is cc-by-nc-3.0."""
    parsed = urlparse(url)
    match parsed.netloc, [part for part in parsed.path.split("/") if part]:
        case "creativecommons.org", ["licenses", kind, version, *_]:
            return f"cc-{kind}-{version}"
        case _:
            return None


def parse_tags(options: Sequence[str]) -> dict[str, str]:
    """Tags from --tag kind:value options."""
    pairs = [option.split(":", 1) for option in options]
    bad = [
        option
        for option, pair in zip(options, pairs, strict=True)
        if len(pair) != 2 or not all(pair)
    ]
    if bad:
        raise ValueError(f"--tag {bad[0]}: not kind:value")
    return dict(pairs)


@dataclass(frozen=True)
class Paragraph:
    text: str
    # The label of the span the paragraph is, for its annotations; None for no span
    label: str | None = None


@dataclass(frozen=True)
class Audio:
    """A span's audio annotation: its label and the recording."""

    label: str
    url: str


@dataclass(frozen=True)
class Narration:
    """The credits every audio annotation of a text shares."""

    licence: str
    author: str


@dataclass(frozen=True)
class Inline:
    title: str
    author: str | None
    licence: str
    source: str
    tags: dict[str, str]
    paragraphs: tuple[Paragraph, ...]
    narration: Narration | None = None
    audio: tuple[Audio, ...] = ()


def escape_spans(text: str) -> str:
    """text with the characters span markup uses escaped (api/src/curated-spans.ts)."""
    return re.sub(r"([\[\]\\])", r"\\\1", text)


def span_markup(paragraphs: Sequence[Paragraph]) -> str:
    """An inline text's markup: paragraphs a blank line apart, a labelled one as
    [text]{label}, as api/src/curated-spans.ts reads it."""
    return "\n\n".join(
        escape_spans(p.text) if p.label is None else f"[{escape_spans(p.text)}]{{{p.label}}}"
        for p in paragraphs
    )


def inline_document(file: Inline) -> CommentedMap:
    """The inline curated file as YAML data. Its audio annotations share the narration's
    credits through a merge key, and those point at the text's source with an alias."""
    source = PlainScalarString(file.source, anchor="story" if file.audio else None)
    document = CommentedMap(
        kind="inline",
        title=file.title,
        **({} if file.author is None else {"author": file.author}),
        licence=file.licence,
        source=source,
        **({"tags": CommentedMap(file.tags)} if file.tags else {}),
        text=LiteralScalarString(span_markup(file.paragraphs)),
    )
    if file.audio:
        if file.narration is None:
            raise ValueError("audio without its narration's credits")
        narration = CommentedMap(
            kind="audio",
            licence=file.narration.licence,
            author=file.narration.author,
            source=source,
        )
        narration.yaml_set_anchor("narration", always_dump=True)
        document["annotations"] = CommentedMap(
            (audio.label, merged(narration, url=audio.url)) for audio in file.audio
        )
    return document


def merged(base: CommentedMap, **fields: str) -> CommentedMap:
    """A mapping of fields that merges base's in with a merge key (<<)."""
    mapping = CommentedMap(fields)
    merge = MergeValue()
    merge.append(base)
    merge.merge_pos = 0
    mapping.add_yaml_merge(merge)
    return mapping


def write(path: Path, file: Inline) -> None:
    yaml = YAML()
    yaml.width = 4096
    yaml.indent(mapping=2, sequence=4, offset=2)
    with path.open("w", encoding="utf-8") as out:
        yaml.dump(inline_document(file), out)


WOLNE_LEKTURY_API = "https://wolnelektury.pl/api/books/"
FOOTER = "\n-----\n"
# An ISBN line, which ends a header with any number of blank lines after it
ISBN_LINE = re.compile(r"^ISBN [0-9X-]+\n", re.MULTILINE)
CREATIVE_COMMONS_URL = re.compile(r"https://creativecommons\.org/licenses/\S+")


class Author(TypedDict):
    name: str


class Book(TypedDict):
    title: str
    # ISO 639-2: pol
    language: str
    # The catalogue page
    url: str
    txt: str
    authors: list[Author]


def work_text(raw: str) -> str:
    """The work in a Wolne Lektury .txt: after its header (author and title, which may wrap,
    then an ISBN line or three blank lines) and before its footer ("-----"), without the line
    indents and *emphasis* the .txt keeps."""
    body = raw.split(FOOTER, maxsplit=1)[0]
    blank = body.find("\n\n\n\n")
    isbn = ISBN_LINE.search(body)
    start = isbn.end() if isbn is not None and (blank < 0 or isbn.start() < blank) else blank
    if start < 0:
        raise ValueError("no blank lines after the header")
    lines = (re.sub(r"\*([^*\n]+)\*", r"\1", line.strip()) for line in body[start:].split("\n"))
    return "\n".join(lines).strip()


def work_licence(raw: str) -> str:
    """The work's licence, from the footer of a Wolne Lektury .txt."""
    parts = raw.split(FOOTER)
    if len(parts) < 2:
        raise ValueError('no "-----" footer')
    footer = parts[1]
    if "Ten utwór jest w domenie publicznej." in footer:
        return "public-domain"
    url = CREATIVE_COMMONS_URL.search(footer)
    licence = None if url is None else creative_commons_licence(url[0])
    if licence is None:
        raise ValueError("the footer names no licence")
    return licence


def wolne_lektury(slug: str, tags: dict[str, str], title: str | None) -> Inline:
    book: Book = json.loads(fetch(f"{WOLNE_LEKTURY_API}{slug}/"))
    if book["language"] != "pol":
        raise ValueError(f"{slug} is in {book['language']}, not pol")
    raw = fetch(book["txt"]).replace("\r\n", "\n")
    author = ", ".join(a["name"] for a in book["authors"])
    return Inline(
        title=title or book["title"],
        author=author or None,
        licence=work_licence(raw),
        source=book["url"],
        tags=tags,
        paragraphs=(Paragraph(work_text(raw)),),
    )


STORY_URL = re.compile(
    r"https://global-asp\.github\.io/storybooks-[a-z-]+/stories/[a-zA-Z_-]+/\d{4}/"
)


@dataclass(frozen=True)
class Page:
    # The page's number on the site, two digits: 02 is the first after the cover
    label: str
    text: str
    narration: str | None


@dataclass(frozen=True)
class Story:
    title: str
    written_by: str
    translated_by: str | None
    read_by: str | None
    # The African Storybook original's title, for a translation of one
    original: str | None
    licence: str
    pages: tuple[Page, ...]


def text_of(element: Tag) -> str:
    """An element's text, whitespace runs one space."""
    return " ".join(element.get_text(" ").split())


def credit(soup: BeautifulSoup, icon: str) -> str | None:
    """The cover's credit beside an icon: pencil, written by; global, translated by;
    megaphone, read by."""
    image = soup.select_one(f'h3 img[src$="/css/{icon}.svg"]')
    heading = None if image is None else image.find_parent("h3")
    name = "" if heading is None else text_of(heading)
    return name or None


def page_of(column: Tag) -> Page | None:
    """A story page from its column (div#textNN), or None for one with no text (the cover)."""
    text = column.select_one("div.def h3")
    if text is None:
        return None
    label = str(column["id"]).removeprefix("text")
    audio = column.select_one(f"audio#audio{label}")
    src = None if audio is None else str(audio.get("src", ""))
    return Page(label, text_of(text), src if src and src.endswith(".mp3") else None)


def parse_story(page: str) -> Story:
    soup = BeautifulSoup(page, "html.parser")
    title = None if soup.title is None else soup.title.get_text().rsplit(" - ", 1)[0]
    written_by = credit(soup, "pencil")
    if not title or written_by is None:
        raise ValueError("no title or author")
    link = soup.select_one('a[rel="license"]')
    href = "" if link is None else str(link.get("href", ""))
    licence = creative_commons_licence(href)
    if licence is None:
        raise ValueError(f"no Creative Commons licence: {href!r}")
    original = soup.select_one('a[href*="africanstorybook.org/reader.php"]')
    pages = tuple(
        found
        for column in soup.select('div.columns[id^="text"]')
        if (found := page_of(column)) is not None
    )
    if not pages or not all(p.text for p in pages):
        raise ValueError("no pages, or an empty one")
    return Story(
        title=" ".join(title.split()),
        written_by=written_by,
        translated_by=credit(soup, "global"),
        read_by=credit(soup, "megaphone"),
        original=None if original is None else text_of(original),
        licence=licence,
        pages=pages,
    )


def byline(story: Story) -> str:
    """The author, then the translation and what it was made from."""
    if story.translated_by is None:
        return story.written_by
    source = "" if story.original is None else f" from African Storybook's “{story.original}”"
    return f"{story.written_by}; translated by {story.translated_by}{source}"


def story_inline(story: Story, source: str, tags: dict[str, str]) -> Inline:
    """The curated file: a span per narrated page, its recording an audio annotation."""
    narrated = {
        p.label: p.narration
        for p in story.pages
        if p.narration is not None and story.read_by is not None
    }
    return Inline(
        title=story.title,
        author=byline(story),
        licence=story.licence,
        source=source,
        tags=tags,
        paragraphs=tuple(
            Paragraph(p.text, p.label if p.label in narrated else None) for p in story.pages
        ),
        narration=None if story.read_by is None else Narration(story.licence, story.read_by),
        audio=tuple(Audio(label, url) for label, url in narrated.items()),
    )


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stderr)
    parser = argparse.ArgumentParser(description="Copy a text into curated/")
    sources = parser.add_subparsers(dest="source", required=True)
    wolnelektury = sources.add_parser("wolnelektury", help="a work from Wolne Lektury")
    wolnelektury.add_argument("slug")
    wolnelektury.add_argument("path", type=Path)
    wolnelektury.add_argument("--title")
    wolnelektury.add_argument("--tag", action="append", default=[])
    storybooks = sources.add_parser("globalstorybooks", help="a Global Storybooks story")
    storybooks.add_argument("url")
    storybooks.add_argument("path", type=Path)
    storybooks.add_argument("--tag", action="append", default=[])
    args = parser.parse_args()
    tags = parse_tags(args.tag)
    match args.source:
        case "wolnelektury":
            slug: str = args.slug
            if not re.fullmatch(r"[a-z0-9-]+", slug):
                wolnelektury.error(f"{slug}: not a catalogue slug")
            file = wolne_lektury(slug, tags, args.title)
        case "globalstorybooks":
            url: str = args.url
            if not STORY_URL.fullmatch(url):
                storybooks.error(f"{url}: not a story page")
            file = story_inline(parse_story(fetch(url)), url, tags)
        case source:
            raise AssertionError(source)
    write(args.path, file)
    log.info("curated %s to %s: %s, %s", args.source, args.path, file.title, file.licence)


if __name__ == "__main__":
    main()
