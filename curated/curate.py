#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = []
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
    annotation. Every language's site has the same markup, so the credits are read by their
    icons, not their localised headings.

The licence and tags are only checked for shape here; api/src/curated.test.ts checks every
file in curated/ against the licences and kinds the API knows."""

import argparse
import html
import json
import logging
import re
import sys
import urllib.request
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

log = logging.getLogger("curate")

USER_AGENT = "skolia-curate"


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request) as response:
        return response.read().decode("utf-8")


def escape_spans(text: str) -> str:
    """text with the characters an inline text's span markup uses escaped, so it reads as itself."""
    return re.sub(r"([\[\]\\])", r"\\\1", text)


def creative_commons_licence(text: str) -> str | None:
    """The licence of the first Creative Commons licence URL in text: cc-by-nc-3.0."""
    match = re.search(r"creativecommons\.org/licenses/([a-z-]+)/(\d\.\d)/", text)
    return None if match is None else f"cc-{match[1]}-{match[2]}"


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
class Audio:
    """A span's audio annotation: its label in the text and the recording."""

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
    # The text with its span markup: plain text passed through escape_spans
    text: str
    narration: Narration | None = None
    audio: tuple[Audio, ...] = ()


def scalar(value: str) -> str:
    """A YAML scalar: a JSON string is one, quoted as JSON quotes it."""
    return json.dumps(value, ensure_ascii=False)


def block(text: str, indent: str) -> list[str]:
    """A literal block's lines, blank lines left empty."""
    return [f"{indent}{line}" if line else "" for line in text.split("\n")]


def inline_yaml(file: Inline) -> str:
    """The inline curated file's YAML. Its audio annotations share the narration's credits
    through a merge key, and point at the text's source with an alias."""
    if file.audio and file.narration is None:
        raise ValueError("audio without its narration's credits")
    lines: list[str] = [
        "kind: inline",
        f"title: {scalar(file.title)}",
        *([] if file.author is None else [f"author: {scalar(file.author)}"]),
        f"licence: {file.licence}",
        f"source: {'&story ' if file.audio else ''}{scalar(file.source)}",
        *(
            ["tags:", *(f"  {kind}: {scalar(value)}" for kind, value in file.tags.items())]
            if file.tags
            else []
        ),
        "text: |-",
        *block(file.text.strip("\n"), "  "),
    ]
    if file.narration is not None and file.audio:
        lines.append("annotations:")
        for i, audio in enumerate(file.audio):
            lines += [f"  {scalar(audio.label)}:", f"    <<: {'&' if i == 0 else '*'}narration"]
            if i == 0:
                lines += [
                    "      kind: audio",
                    f"      licence: {file.narration.licence}",
                    f"      author: {scalar(file.narration.author)}",
                    "      source: *story",
                ]
            lines.append(f"    url: {scalar(audio.url)}")
    return "\n".join(lines) + "\n"


def write(path: Path, file: Inline) -> None:
    path.write_text(inline_yaml(file), encoding="utf-8")


WOLNE_LEKTURY_API = "https://wolnelektury.pl/api/books/"
FOOTER = "\n-----\n"
# An ISBN line, which ends a header with any number of blank lines after it
ISBN_LINE = re.compile(r"^ISBN [0-9X-]+\n", re.MULTILINE)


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
    licence = creative_commons_licence(footer)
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
        text=escape_spans(work_text(raw)),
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


def plain(fragment: str) -> str:
    """An HTML fragment's text: tags dropped, entities decoded, whitespace runs one space."""
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", fragment)).split())


def credit(page: str, icon: str) -> str | None:
    """The cover's credit beside an icon: pencil, written by; global, translated by;
    megaphone, read by."""
    match = re.search(rf'css/{icon}\.svg"[^>]*></span>([^<]*)</h3>', page)
    name = "" if match is None else plain(match[1])
    return name or None


def parse_story(page: str) -> Story:
    title = re.search(r"<title>(.*) - [^<]*</title>", page)
    written_by = credit(page, "pencil")
    if title is None or written_by is None:
        raise ValueError("no title or author")
    link = re.search(r'rel="license" href="([^"]*)"', page)
    licence = creative_commons_licence("" if link is None else link[1])
    if licence is None:
        raise ValueError(f"no Creative Commons licence: {link}")
    original = re.search(r'africanstorybook\.org/reader\.php\?id=\d+"[^>]*>([^<]*)</a>', page)
    narration = dict(re.findall(r'<audio id="audio(\d+)"[^>]*src="([^"]+\.mp3)"', page))
    pages = tuple(
        Page(label, plain(text), narration.get(label))
        for label, text in re.findall(
            r'<div id="text(\d+)" class="columns">.*?level\d-txt def"><h3>(.*?)</h3>',
            page,
            re.DOTALL,
        )
    )
    if not pages or not all(p.text for p in pages):
        raise ValueError("no pages, or an empty one")
    return Story(
        title=plain(title[1]),
        written_by=written_by,
        translated_by=credit(page, "global"),
        read_by=credit(page, "megaphone"),
        original=None if original is None else plain(original[1]),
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
        text="\n\n".join(
            f"[{escape_spans(p.text)}]{{{p.label}}}"
            if p.label in narrated
            else escape_spans(p.text)
            for p in story.pages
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
