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
