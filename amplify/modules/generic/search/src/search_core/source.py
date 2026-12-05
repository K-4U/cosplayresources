"""Reads the DynamoDB tables and builds the index. The scan is injected so tests (and the handler) decide how rows arrive."""
from typing import Any, Callable, Iterable, Iterator, Mapping

from .documents import author_name, news_doc, profile_doc, store_doc, tip_doc
from .engine import SearchIndex

# Keys of the table-name mapping (the handler fills it from environment variables).
TABLE_KEYS = ('tip', 'store', 'news', 'profile', 'tipTag', 'storeTag', 'location')

Scan = Callable[[str], Iterable[dict]]


def unmarshal(value: Mapping[str, Any]) -> Any:
    """One DynamoDB attribute value ({'S': 'x'}) -> plain Python. Only what these tables use."""
    (kind, raw), = value.items()
    if kind == 'S':
        return raw
    if kind == 'N':
        number = float(raw)
        return int(number) if number.is_integer() else number
    if kind == 'BOOL':
        return raw
    if kind == 'NULL':
        return None
    if kind == 'L':
        return [unmarshal(entry) for entry in raw]
    if kind == 'M':
        return {key: unmarshal(entry) for key, entry in raw.items()}
    if kind in ('SS', 'NS'):
        return list(raw)
    raise ValueError(f'unsupported DynamoDB type {kind}')


def scan_table(client: Any, table_name: str) -> Iterator[dict]:
    """Every row of a table, following the pagination. `client` is a boto3 dynamodb client."""
    start_key = None
    while True:
        page = client.scan(TableName=table_name, **({'ExclusiveStartKey': start_key} if start_key else {}))
        for item in page.get('Items', []):
            yield {key: unmarshal(value) for key, value in item.items()}
        start_key = page.get('LastEvaluatedKey')
        if not start_key:
            return


def load_index(scan: Scan, tables: Mapping[str, str]) -> SearchIndex:
    tip_tags = {row['id']: row['name'] for row in scan(tables['tipTag']) if row.get('id') and row.get('name')}
    store_tags = {row['id']: row['name'] for row in scan(tables['storeTag']) if row.get('id') and row.get('name')}
    # Branch cities per store: a search for "Utrecht" finds a store that has a shop there. Soft-deleted and closed
    # branches are skipped: a closed shop is not a shop to visit.
    cities: dict[str, set[str]] = {}
    for row in scan(tables['location']):
        if row.get('storeId') and row.get('city') and not row.get('deletedAt') and not row.get('closedAt'):
            cities.setdefault(row['storeId'], set()).add(row['city'])
    profiles = [row for row in scan(tables['profile']) if row.get('userId')]
    authors = {row['userId']: name for row in profiles if (name := author_name(row))}
    docs = []
    docs += [tip_doc(row, tip_tags, authors) for row in scan(tables['tip']) if row.get('id')]
    docs += [store_doc(row, store_tags, sorted(cities.get(row['id'], ()))) for row in scan(tables['store']) if row.get('id')]
    docs += [profile_doc(row) for row in profiles]
    docs += [news_doc(row) for row in scan(tables['news']) if row.get('id')]
    return SearchIndex(docs)
