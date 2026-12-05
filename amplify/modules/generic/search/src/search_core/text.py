"""Text helpers shared by indexing and querying. The SAME normalisation runs on both sides, so accents and case never matter."""
import re
import unicodedata

_SPLIT = re.compile(r'[\W_]+')


def normalize(value: str) -> str:
    """Lowercases and strips accents so 'Café' matches 'cafe'."""
    decomposed = unicodedata.normalize('NFD', value)
    return ''.join(c for c in decomposed if not unicodedata.combining(c)).lower()


def tokenize(value: str) -> list[str]:
    """Normalised words: split on everything that is not a letter or digit."""
    return [token for token in _SPLIT.split(normalize(value)) if token]


def allowed_typos(length: int) -> int:
    """How many typos a word of this length may have: none for short words, where one edit changes the meaning."""
    if length < 4:
        return 0
    return 1 if length < 8 else 2


def plain_text(markdown: str | None) -> str:
    """Markdown to plain text for matching and snippets: links and images keep their label, formatting marks go."""
    if not markdown:
        return ''
    text = re.sub(r'!\[([^\]]*)\]\([^)]*\)', r'\1', markdown)
    text = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', text)
    text = re.sub(r'<[^>]+>', ' ', text)
    text = re.sub(r'(?m)^[\s>#*+-]+', '', text)
    text = re.sub(r'[*_`~#>]', '', text)
    return re.sub(r'\s+', ' ', text).strip()


def excerpt_of(markdown: str | None, max_length: int = 160) -> str | None:
    """A short plain-text snippet, cut at a word boundary. None when there is nothing to show."""
    text = plain_text(markdown)
    if not text:
        return None
    if len(text) <= max_length:
        return text
    cut = text[:max_length]
    space = cut.rfind(' ')
    return (cut[:space] if space > max_length * 0.6 else cut).rstrip() + '…'


def _fold(text: str) -> tuple[str, list[int]]:
    """`normalize` per character, so every folded character maps back to the index it came from in `text`."""
    folded: list[str] = []
    origin: list[int] = []
    for index, char in enumerate(text):
        for piece in normalize(char):
            folded.append(piece)
            origin.append(index)
    return ''.join(folded), origin


def snippet_of(text: str | None, words: list[str], max_length: int = 160) -> str | None:
    """The passage of `text` (plain text) that holds the most of the query's words, cut at word boundaries with an
    ellipsis where it was cut. None when no word occurs in it: the match is in the title or tags, so the caller falls
    back to the start of the text. Words match anywhere in a word, like the index does (prefix, middle)."""
    if not text or not words:
        return None
    folded, origin = _fold(text)
    found = sorted({m.start() for word in words for m in re.finditer(re.escape(word), folded)})
    if not found:
        return None

    lead = max_length // 4  # context before the match

    def window(match: int) -> int:
        return max(0, match - lead)

    def covered(match: int) -> int:
        part = folded[window(match):window(match) + max_length]
        return sum(1 for word in words if word in part)

    best = max(found[:50], key=lambda match: (covered(match), -match))  # the earliest window wins a tie
    begin = origin[window(best)]
    if begin > 0 and text[begin - 1] != ' ':  # start at a word, but never past the match
        space = text.find(' ', begin)
        if space != -1 and space < origin[best]:
            begin = space + 1
    passage = text[begin:begin + max_length]
    if begin + max_length < len(text):
        space = passage.rfind(' ')
        passage = (passage[:space] if space > max_length * 0.6 else passage).rstrip() + '…'
    return ('…' if begin > 0 else '') + passage
