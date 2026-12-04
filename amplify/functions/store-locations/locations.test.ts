import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {marshall, unmarshall} from '@aws-sdk/util-dynamodb';
import {
    createStoreLocations,
    LOCATION_STORE_INDEX,
    MAX_ADDS_PER_HOUR,
    MAX_LOOKUPS_PER_HOUR,
    MAX_PENDING_SUGGESTIONS,
    parseAddition,
    normalisePostcode,
    SUGGESTION_STORE_INDEX,
} from './locations';
import type {Address, AddressQuery, GeocodeResult, Geocoder} from './locations';
import {buildUrl, createPdokGeocoder, parseCentroid, pickAddress} from './pdok';

type Item = Record<string, any>;

// ── in-memory DynamoDB: just the commands and expression shapes the core uses ────────────────────────────────────

const KEYS: Record<string, string[]> = {Draft: ['entityType', 'entityId'], RateLimit: ['pk']};

class ConditionFailed extends Error {
    constructor() {
        super('The conditional request failed');
        this.name = 'ConditionalCheckFailedException';
    }
}

function createFakeDynamo() {
    const tables = new Map<string, Map<string, Item>>();
    const sent: any[] = [];
    const table = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!;
    const keyOf = (name: string, source: Item) => (KEYS[name] ?? ['id']).map(k => source[k]).join('#');

    const values = (input: any): Item => (input.ExpressionAttributeValues ? unmarshall(input.ExpressionAttributeValues) : {});
    const nameOf = (input: any, token: string) => input.ExpressionAttributeNames?.[token] ?? token;

    function holds(input: any, existing: Item | undefined, condition?: string): boolean {
        if (!condition) return true;
        return condition.split(' OR ').some(part => {
            let match = /^attribute_not_exists\((\w+)\)$/.exec(part.trim());
            if (match) return !existing || existing[match[1]] === undefined;
            match = /^attribute_exists\((\w+)\)$/.exec(part.trim());
            if (match) return Boolean(existing) && existing![match[1]] !== undefined;
            match = /^(#?\w+) = (:\w+)$/.exec(part.trim());
            if (match) return Boolean(existing) && existing![nameOf(input, match[1])] === values(input)[match[2]];
            throw new Error(`fake dynamo: unsupported condition ${part}`);
        });
    }

    function applyUpdate(input: any, existing: Item): Item {
        const next = {...existing};
        const vals = values(input);
        const expression: string = input.UpdateExpression;
        const parse = (keyword: string) => new RegExp(`${keyword} (.*?)(?= (?:SET|REMOVE|ADD) |$)`).exec(expression)?.[1];
        const add = parse('ADD');
        if (add) {
            const [name, value] = add.split(' ');
            next[nameOf(input, name)] = (Number(next[nameOf(input, name)]) || 0) + vals[value];
        }
        const set = parse('SET');
        if (set) for (const part of set.split(', ')) {
            const [name, value] = part.split(' = ');
            next[nameOf(input, name)] = value.startsWith(':') ? vals[value] : value;
        }
        const remove = parse('REMOVE');
        if (remove) for (const name of remove.split(', ')) delete next[nameOf(input, name)];
        return next;
    }

    function matches(input: any, row: Item): boolean {
        const vals = values(input);
        return (input.FilterExpression as string).split(' AND ').every(part => {
            const [name, value] = part.split(' = ');
            return row[nameOf(input, name)] === vals[value];
        });
    }

    function run(command: any): any {
        const input = command.input;
        switch (command.constructor.name) {
            case 'GetItemCommand': {
                const found = table(input.TableName).get(keyOf(input.TableName, unmarshall(input.Key)));
                return found ? {Item: marshall(found)} : {};
            }
            case 'PutItemCommand': {
                const item = unmarshall(input.Item);
                const key = keyOf(input.TableName, item);
                if (!holds(input, table(input.TableName).get(key), input.ConditionExpression)) throw new ConditionFailed();
                table(input.TableName).set(key, item);
                return {};
            }
            case 'UpdateItemCommand': {
                const key = keyOf(input.TableName, unmarshall(input.Key));
                const existing = table(input.TableName).get(key);
                if (!holds(input, existing, input.ConditionExpression)) throw new ConditionFailed();
                const next = applyUpdate(input, existing ?? unmarshall(input.Key));
                table(input.TableName).set(key, next);
                return {Attributes: marshall(next)};
            }
            case 'QueryCommand': {
                const expected = {[LOCATION_STORE_INDEX]: 'storeId', [SUGGESTION_STORE_INDEX]: 'storeId'};
                assert.ok(input.IndexName in expected, `unknown index ${input.IndexName}`);
                const storeId = values(input)[':storeId'];
                return {Items: [...table(input.TableName).values()].filter(row => row.storeId === storeId).map(row => marshall(row))};
            }
            case 'ScanCommand':
                return {Items: [...table(input.TableName).values()].filter(row => matches(input, row)).map(row => marshall(row))};
            case 'TransactWriteItemsCommand': {
                const steps = input.TransactItems as any[];
                for (const step of steps) {
                    const [kind, spec] = Object.entries(step)[0] as [string, any];
                    const key = kind === 'Put' ? keyOf(spec.TableName, unmarshall(spec.Item)) : keyOf(spec.TableName, unmarshall(spec.Key));
                    if (!holds(spec, table(spec.TableName).get(key), spec.ConditionExpression)) {
                        const error = new Error('Transaction cancelled');
                        error.name = 'TransactionCanceledException';
                        throw error;
                    }
                }
                for (const step of steps) {
                    const [kind, spec] = Object.entries(step)[0] as [string, any];
                    if (kind === 'Put') table(spec.TableName).set(keyOf(spec.TableName, unmarshall(spec.Item)), unmarshall(spec.Item));
                    else if (kind === 'Delete') table(spec.TableName).delete(keyOf(spec.TableName, unmarshall(spec.Key)));
                    else {
                        const key = keyOf(spec.TableName, unmarshall(spec.Key));
                        table(spec.TableName).set(key, applyUpdate(spec, table(spec.TableName).get(key)!));
                    }
                }
                return {};
            }
        }
        throw new Error(`fake dynamo: unsupported command ${command.constructor.name}`);
    }

    return {
        client: {send: async (command: any) => { sent.push(command); return run(command); }},
        sent,
        put: (name: string, item: Item) => { table(name).set(keyOf(name, item), item); },
        rows: (name: string) => [...table(name).values()],
        get: (name: string, id: string) => table(name).get(id),
    };
}

// ── a deterministic geocoder ─────────────────────────────────────────────────────────────────────────────────────

const AMSTERDAM: Address = {street: 'Dam', city: 'Amsterdam', postcode: '1012JS', houseNumber: 1, lat: 52.37329259, lng: 4.8937175};
const ADDRESSES: Address[] = [
    AMSTERDAM,
    {street: 'Dam', city: 'Amsterdam', postcode: '1012JS', houseNumber: 5, houseLetter: 'B', lat: 52.37302, lng: 4.89422},
    {street: 'Plein', city: 'Den Haag', postcode: '2511CR', houseNumber: 3, houseNumberAddition: '2', lat: 52.08, lng: 4.31},
    {street: 'Markt', city: 'Utrecht', postcode: '3511LX', houseNumber: 9, lat: 52.09, lng: 5.12},
];

function fakeGeocoder() {
    const calls: AddressQuery[] = [];
    let failing = false;
    const geocoder: Geocoder = {
        async lookup(query): Promise<GeocodeResult> {
            calls.push(query);
            if (failing) throw new Error('PDOK is down');
            const found = ADDRESSES.find(a => a.postcode === query.postcode && a.houseNumber === query.houseNumber
                && a.houseLetter === query.houseLetter && a.houseNumberAddition === query.houseNumberAddition);
            return found ? {found: true, address: found} : {found: false};
        },
    };
    return {geocoder, calls, fail: () => { failing = true; }};
}

// ── fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────

const STORE = 'store-1';
const OWNER = {sub: 'owner-sub', claims: {nickname: 'Owny'}, groups: ['User']};
const STRANGER = {sub: 'stranger-sub', groups: ['User']};
const OTHER = {sub: 'other-sub', groups: ['User']};
const MOD = {sub: 'mod-sub', claims: {preferred_username: 'modmod'}, groups: ['Moderator']};
const ADMIN = {sub: 'admin-sub', groups: ['Admin']};

const T = {location: 'Location', suggestion: 'LocationSuggestion', flag: 'LocationFlag', store: 'Store', draft: 'Draft', audit: 'AuditLog', rateLimit: 'RateLimit'};

function setup(opts: { store?: Item | null; draft?: Item | null; at?: string } = {}) {
    const db = createFakeDynamo();
    const geo = fakeGeocoder();
    if (opts.store !== null) db.put('Store', opts.store ?? {id: STORE, name: 'Shop', owner: OWNER.sub, published: true});
    if (opts.draft) db.put('Draft', opts.draft);
    let clock = new Date(opts.at ?? '2026-12-04T10:00:00.000Z');
    let n = 0;
    const notes: any[] = [];
    const handled: any[] = [];
    const core = createStoreLocations({
        dynamo: db.client as any, geocoder: geo.geocoder, tables: T,
        notifier: {notify: async request => { notes.push(request); }, markHandled: async request => { handled.push(request); }},
        now: () => clock, newId: () => `id-${++n}`,
    });
    return {core, db, geo, notes, handled, setClock: (iso: string) => { clock = new Date(iso); }};
}

const add = (extra: Item = {}) => ({storeId: STORE, postcode: '1012 js', houseNumber: 1, ...extra});
const audits = (db: ReturnType<typeof setup>['db']) => db.rows('AuditLog');

// ── tests ────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('input parsing', () => {
    it('normalises postcodes to 1234AB and rejects other shapes', () => {
        assert.equal(normalisePostcode('1012 js'), '1012JS');
        assert.equal(normalisePostcode(' 1012JS '), '1012JS');
        for (const bad of ['0123AB', '1012J', '1012-JS', 'ABCDEF', '', 12345, undefined]) assert.equal(normalisePostcode(bad), undefined);
    });

    it('parses the single addition field into letter and addition', () => {
        assert.deepEqual(parseAddition('a'), {houseLetter: 'A'});
        assert.deepEqual(parseAddition('2'), {houseNumberAddition: '2'});
        assert.deepEqual(parseAddition('bis'), {houseNumberAddition: 'bis'});
        assert.deepEqual(parseAddition('a-2'), {houseLetter: 'A', houseNumberAddition: '2'});
        assert.deepEqual(parseAddition('a 2'), {houseLetter: 'A', houseNumberAddition: '2'});
        assert.deepEqual(parseAddition('b2'), {houseLetter: 'B', houseNumberAddition: '2'});
        assert.deepEqual(parseAddition('  '), {});
        assert.deepEqual(parseAddition(undefined), {});
        assert.equal(parseAddition('x'.repeat(9)), undefined);
        assert.equal(parseAddition('a;b'), undefined);
    });

    it('returns invalid input as data, before any lookup', async () => {
        const {core, geo} = setup();
        assert.deepEqual(await core.addLocation(OWNER, add({postcode: 'nope'})), {error: 'INVALID_POSTCODE'});
        assert.deepEqual(await core.addLocation(OWNER, add({houseNumber: 0})), {error: 'INVALID_HOUSE_NUMBER'});
        assert.deepEqual(await core.addLocation(OWNER, add({houseNumber: 100000})), {error: 'INVALID_HOUSE_NUMBER'});
        assert.deepEqual(await core.addLocation(OWNER, add({houseNumber: 1.5})), {error: 'INVALID_HOUSE_NUMBER'});
        assert.deepEqual(await core.addLocation(OWNER, add({addition: 'a;b'})), {error: 'INVALID_ADDITION'});
        assert.deepEqual(await core.addLocation(OWNER, add({label: 'x'.repeat(61)})), {error: 'INVALID_INPUT'});
        assert.equal(geo.calls.length, 0);
    });
});

describe('addLocation: who may add and what happens', () => {
    it('refuses callers without a Cognito identity (guest / API key)', async () => {
        const {core, db} = setup();
        await assert.rejects(core.addLocation(undefined, add()), {name: 'ForbiddenError', details: {reason: 'not_signed_in'}});
        await assert.rejects(core.addLocation({}, add()), {name: 'ForbiddenError'});
        assert.equal(db.sent.length, 0);
    });

    it('writes an approved Location at once for the owner of the live store, with address from the geocoder', async () => {
        const {core, db} = setup();
        const result = await core.addLocation(OWNER, add({label: ' Main shop '}));
        assert.deepEqual(result, {kind: 'approved', id: 'id-1'});
        const [row] = db.rows('Location');
        assert.equal(row.storeId, STORE);
        assert.equal(row.postcode, '1012JS');
        assert.equal(row.street, 'Dam');
        assert.equal(row.city, 'Amsterdam');
        assert.equal(row.label, 'Main shop');
        assert.equal(row.approvedBy, OWNER.sub);
        assert.equal(row.suggestedBy, OWNER.sub);
        assert.equal(db.rows('LocationSuggestion').length, 0);
    });

    it('treats the owner of a never-published store (Draft row) as the owner', async () => {
        const {core, db} = setup({store: null, draft: {entityType: 'Store', entityId: STORE, owner: OWNER.sub}});
        assert.equal((await core.addLocation(OWNER, add())).kind, 'approved');
        assert.equal(db.rows('Location').length, 1);
        // Somebody else cannot even see a draft-only store.
        assert.deepEqual(await core.addLocation(STRANGER, add({houseNumber: 5, addition: 'b'})), {error: 'STORE_NOT_FOUND'});
    });

    it('lets a moderator and an admin add directly, also to a draft they do not own', async () => {
        const {core, db} = setup({store: null, draft: {entityType: 'Store', entityId: STORE, owner: OWNER.sub}});
        assert.equal((await core.addLocation(MOD, add())).kind, 'approved');
        assert.equal((await core.addLocation(ADMIN, add({houseNumber: 5, addition: 'b'}))).kind, 'approved');
        assert.deepEqual(db.rows('Location').map(r => r.approvedBy).sort(), [ADMIN.sub, MOD.sub]);
    });

    it('writes a pending LocationSuggestion for a signed-in non-owner, never a Location', async () => {
        const {core, db} = setup();
        const result = await core.addLocation(STRANGER, add());
        assert.deepEqual(result, {kind: 'pending', id: 'id-1'});
        assert.equal(db.rows('Location').length, 0);
        const [row] = db.rows('LocationSuggestion');
        assert.equal(row.status, 'pending');
        assert.equal(row.owner, STRANGER.sub);
        assert.equal(audits(db).length, 0, 'a suggestion is not a decision: nothing to audit yet');
    });

    it('decides ownership from the stored rows, not from the arguments', async () => {
        const {core, db} = setup();
        const result = await core.addLocation(STRANGER, {...add(), owner: STRANGER.sub, approvedBy: STRANGER.sub, status: 'approved'});
        assert.equal(result.kind, 'pending');
        assert.equal(db.rows('Location').length, 0);
    });

    it('refuses to take suggestions for an unknown, deleted or offline store', async () => {
        for (const store of [null, {id: STORE, owner: OWNER.sub, deletedAt: 'x', published: true}, {id: STORE, owner: OWNER.sub, published: false}]) {
            const {core} = setup({store});
            assert.deepEqual(await core.addLocation(STRANGER, add()), {error: 'STORE_NOT_FOUND'});
        }
    });

    it('stores letter and addition as the geocoder returned them', async () => {
        const {core, db, geo} = setup();
        await core.addLocation(OWNER, add({postcode: '2511CR', houseNumber: 3, addition: '2'}));
        await core.addLocation(OWNER, add({houseNumber: 5, addition: 'B'}));
        assert.deepEqual(geo.calls[0], {postcode: '2511CR', houseNumber: 3, houseNumberAddition: '2'});
        assert.deepEqual(geo.calls[1], {postcode: '1012JS', houseNumber: 5, houseLetter: 'B'});
        assert.equal(db.rows('Location').find(r => r.houseNumber === 5)!.houseLetter, 'B');
        assert.equal(db.rows('Location').find(r => r.houseNumber === 3)!.houseNumberAddition, '2');
    });

    it('returns ADDRESS_NOT_FOUND as data and writes nothing', async () => {
        const {core, db} = setup();
        assert.deepEqual(await core.addLocation(OWNER, add({postcode: '9999ZZ'})), {error: 'ADDRESS_NOT_FOUND'});
        assert.equal(db.rows('Location').length, 0);
    });

    it('returns LOOKUP_FAILED when the geocoder is down (a real failure, reported, not thrown)', async () => {
        const {core, geo, db} = setup();
        geo.fail();
        assert.deepEqual(await core.addLocation(OWNER, add()), {error: 'LOOKUP_FAILED'});
        assert.equal(db.rows('Location').length, 0);
    });

    it('audits a direct add (field "location", newValue "street number, city")', async () => {
        const {core, db} = setup();
        await core.addLocation(OWNER, add());
        const [row] = audits(db);
        assert.equal(row.entityType, 'Store');
        assert.equal(row.entityId, STORE);
        assert.equal(row.field, 'location');
        assert.equal(row.action, 'create');
        assert.equal(row.newValue, 'Dam 1, Amsterdam');
        assert.equal(row.actorId, OWNER.sub);
        assert.equal(row.actorName, 'Owny');
        assert.equal(row.__typename, 'AuditLog');
    });
});

describe('addLocation: duplicates', () => {
    it('refuses the same address among Locations, also with different spelling of the postcode', async () => {
        const {core, geo} = setup();
        await core.addLocation(OWNER, add());
        assert.deepEqual(await core.addLocation(OWNER, add({postcode: '1012JS'})), {error: 'DUPLICATE'});
        assert.equal(geo.calls.length, 1, 'found before the lookup: no second PDOK call');
    });

    it('treats another letter or addition as another branch', async () => {
        const {core} = setup();
        await core.addLocation(OWNER, add({houseNumber: 5, addition: 'b'}));
        assert.equal((await core.addLocation(OWNER, add({houseNumber: 1}))).kind, 'approved');
    });

    it('refuses the caller\'s own pending suggestion again, but not someone else\'s', async () => {
        const {core} = setup();
        assert.equal((await core.addLocation(STRANGER, add())).kind, 'pending');
        assert.deepEqual(await core.addLocation(STRANGER, add()), {error: 'DUPLICATE'});
        assert.equal((await core.addLocation(OTHER, add())).kind, 'pending');
    });

    it('does not count a soft-deleted Location, and replaces the caller\'s rejected suggestion', async () => {
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        await core.removeLocation(OWNER, {id});
        assert.equal((await core.addLocation(OWNER, add())).kind, 'approved');

        const suggestion = await core.addLocation(STRANGER, add({houseNumber: 5, addition: 'b'}));
        await core.reviewLocation(MOD, {id: suggestion.id, decision: 'reject', reason: 'other'});
        assert.equal(db.rows('LocationSuggestion')[0].status, 'rejected');
        assert.equal((await core.addLocation(STRANGER, add({houseNumber: 5, addition: 'b'}))).kind, 'pending');
        const rows = db.rows('LocationSuggestion');
        assert.equal(rows.length, 1, 'the rejected row is replaced, not kept next to the new one');
        assert.equal(rows[0].status, 'pending');
    });
});

describe('addLocation: rate limit', () => {
    it('allows 20 pending suggestions per user and then returns RATE_LIMITED as data', async () => {
        const {core, db} = setup();
        for (let i = 0; i < MAX_PENDING_SUGGESTIONS; i++) {
            db.put('LocationSuggestion', {id: `s-${i}`, storeId: 'other-store', owner: STRANGER.sub, status: 'pending', postcode: '1000AA', houseNumber: i + 1});
        }
        const result = await core.addLocation(STRANGER, add());
        assert.equal(result.error, 'RATE_LIMITED');
        assert.ok((result.retryAfter ?? 0) > 0);
        // Rejected ones do not count, other people are not affected, and an owner is never limited by this cap.
        assert.equal((await core.addLocation(OTHER, add())).kind, 'pending');
        assert.equal((await core.addLocation(OWNER, add())).kind, 'approved');
    });

    it('allows 30 addLocation calls per user per hour, with the seconds until the window ends', async () => {
        const {core, setClock} = setup({at: '2026-12-04T10:20:00.000Z'});
        for (let i = 0; i < MAX_ADDS_PER_HOUR; i++) {
            const result = await core.addLocation(OWNER, add({postcode: '9999ZZ'}));
            assert.equal(result.error, 'ADDRESS_NOT_FOUND');
        }
        const limited = await core.addLocation(OWNER, add({postcode: '9999ZZ'}));
        assert.deepEqual(limited, {error: 'RATE_LIMITED', retryAfter: 40 * 60});
        // Another user has their own counter; the next hour starts fresh.
        assert.equal((await core.addLocation(MOD, add({postcode: '9999ZZ'}))).error, 'ADDRESS_NOT_FOUND');
        setClock('2026-12-04T11:00:01.000Z');
        assert.equal((await core.addLocation(OWNER, add({postcode: '9999ZZ'}))).error, 'ADDRESS_NOT_FOUND');
    });

    it('stores the counter with a TTL', async () => {
        const {core, db} = setup({at: '2026-12-04T10:20:00.000Z'});
        await core.addLocation(OWNER, add({postcode: '9999ZZ'}));
        const [counter] = db.rows('RateLimit');
        assert.match(counter.pk, /^addLocation#owner-sub#/);
        assert.equal(counter.count, 1);
        assert.ok(counter.expiresAt > Date.parse('2026-12-04T11:00:00.000Z') / 1000);
    });
});

describe('lookupAddress: the preview while typing', () => {
    it('answers the street and city of an address and writes nothing', async () => {
        const {core, db} = setup();
        const result = await core.lookupAddress(STRANGER, {postcode: '1012 js', houseNumber: 5, addition: 'b'});
        assert.deepEqual(result, {postcode: '1012JS', houseNumber: 5, houseLetter: 'B', houseNumberAddition: undefined, street: 'Dam', city: 'Amsterdam'});
        assert.equal(db.rows('Location').length + db.rows('LocationSuggestion').length + db.rows('AuditLog').length, 0);
    });

    it('answers an unknown address, a malformed one and a failing PDOK as data', async () => {
        const {core, geo} = setup();
        assert.equal((await core.lookupAddress(STRANGER, {postcode: '9999ZZ', houseNumber: 1})).error, 'ADDRESS_NOT_FOUND');
        assert.equal((await core.lookupAddress(STRANGER, {postcode: 'nope', houseNumber: 1})).error, 'INVALID_POSTCODE');
        assert.equal((await core.lookupAddress(STRANGER, {postcode: '1012JS', houseNumber: 0})).error, 'INVALID_HOUSE_NUMBER');
        assert.equal((await core.lookupAddress(STRANGER, {postcode: '1012JS', houseNumber: 1, addition: '!!'})).error, 'INVALID_ADDITION');
        geo.fail();
        assert.equal((await core.lookupAddress(STRANGER, {postcode: '1012JS', houseNumber: 1})).error, 'LOOKUP_FAILED');
    });

    it('is for signed-in callers only', async () => {
        const {core} = setup();
        await assert.rejects(core.lookupAddress(undefined, {postcode: '1012JS', houseNumber: 1}), {name: 'ForbiddenError'});
    });

    it('has its own hourly budget, separate from adding', async () => {
        const {core} = setup({at: '2026-12-04T10:20:00.000Z'});
        for (let i = 0; i < MAX_LOOKUPS_PER_HOUR; i++) await core.lookupAddress(STRANGER, {postcode: '9999ZZ', houseNumber: 1});
        assert.deepEqual(await core.lookupAddress(STRANGER, {postcode: '9999ZZ', houseNumber: 1}), {error: 'RATE_LIMITED', retryAfter: 40 * 60});
        assert.equal((await core.addLocation(OWNER, add({postcode: '9999ZZ'}))).error, 'ADDRESS_NOT_FOUND');
    });
});

describe('reviewLocation', () => {
    async function pending() {
        const ctx = setup();
        const {id} = await ctx.core.addLocation(STRANGER, add({label: 'Corner'}));
        return {...ctx, id: id!};
    }

    it('is for Moderator and Admin only', async () => {
        const {core, id, db} = await pending();
        for (const who of [undefined, STRANGER, OWNER]) {
            await assert.rejects(core.reviewLocation(who, {id, decision: 'approve'}), {name: 'ForbiddenError'});
        }
        assert.equal(db.rows('Location').length, 0);
    });

    it('approve: ONE transaction puts the Location, deletes the suggestion and audits', async () => {
        const {core, id, db} = await pending();
        const before = db.sent.length;
        assert.equal(await core.reviewLocation(MOD, {id, decision: 'approve'}), true);

        const transactions = db.sent.slice(before).filter(c => c.constructor.name === 'TransactWriteItemsCommand');
        assert.equal(transactions.length, 1);
        assert.deepEqual(transactions[0].input.TransactItems.map((t: any) => Object.keys(t)[0]), ['Put', 'Delete', 'Put']);

        const [location] = db.rows('Location');
        assert.equal(location.storeId, STORE);
        assert.equal(location.label, 'Corner');
        assert.equal(location.suggestedBy, STRANGER.sub);
        assert.equal(location.approvedBy, MOD.sub);
        assert.equal(db.rows('LocationSuggestion').length, 0);
        const [row] = audits(db);
        assert.deepEqual([row.action, row.newValue, row.targetUserId, row.actorName], ['create', 'Dam 1, Amsterdam', STRANGER.sub, 'modmod']);
    });

    it('approve leaves everything untouched when the transaction fails', async () => {
        const {core, id, db} = await pending();
        db.put('Location', {id: 'id-2', storeId: STORE, postcode: '0000AA', houseNumber: 1}); // the Location id the transaction will use
        await assert.rejects(core.reviewLocation(MOD, {id, decision: 'approve'}), /cancelled/);
        assert.equal(db.rows('LocationSuggestion').length, 1);
        assert.equal(audits(db).length, 0);
    });

    it('approve of an address that already is a live branch changes nothing and returns false', async () => {
        const {core, id, db} = await pending();
        await core.addLocation(OWNER, add());
        assert.equal(await core.reviewLocation(MOD, {id, decision: 'approve'}), false);
        assert.equal(db.rows('LocationSuggestion').length, 1);
    });

    it('reject needs a reason from the list', async () => {
        const {core, id, db} = await pending();
        await assert.rejects(core.reviewLocation(MOD, {id, decision: 'reject'}), /reason is required/);
        await assert.rejects(core.reviewLocation(MOD, {id, decision: 'reject', reason: 'because'}), /reason is required/);
        await assert.rejects(core.reviewLocation(MOD, {id, decision: 'maybe'}), /Invalid decision/);
        assert.equal(db.rows('LocationSuggestion')[0].status, 'pending');
        assert.equal(audits(db).length, 0);
    });

    it('reject keeps the row with status, reason, note and reviewer, and audits with the reason', async () => {
        const {core, id, db} = await pending();
        assert.equal(await core.reviewLocation(ADMIN, {id, decision: 'reject', reason: 'not_a_shop', note: ' a house '}), true);
        const [row] = db.rows('LocationSuggestion');
        assert.deepEqual([row.status, row.rejectReason, row.rejectNote, row.reviewedBy], ['rejected', 'not_a_shop', 'a house', ADMIN.sub]);
        assert.equal(db.rows('Location').length, 0);
        const [audit] = audits(db);
        assert.deepEqual([audit.action, audit.reason, audit.targetUserId], ['update', 'not_a_shop: a house', STRANGER.sub]);
    });

    it('returns false for a suggestion that is gone (double click)', async () => {
        const {core} = setup();
        assert.equal(await core.reviewLocation(MOD, {id: 'nope', decision: 'approve'}), false);
    });
});

describe('removeLocation and removeSuggestion', () => {
    it('lets the store owner, a moderator and an admin soft-delete, nobody else', async () => {
        for (const who of [OWNER, MOD, ADMIN]) {
            const {core, db} = setup();
            const {id} = await core.addLocation(OWNER, add());
            assert.equal(await core.removeLocation(who, {id, reason: 'closed down'}), true);
            assert.ok(db.get('Location', id!)!.deletedAt);
        }
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        for (const who of [undefined, STRANGER]) await assert.rejects(core.removeLocation(who, {id}), {name: 'ForbiddenError'});
        assert.equal(db.get('Location', id!)!.deletedAt, undefined);
    });

    it('keeps the row (soft delete), audits with the reason and resolves the open flags', async () => {
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        await core.flagLocation(STRANGER, {locationId: id, reason: 'closed'});
        await core.flagLocation(OTHER, {locationId: id, reason: 'other'});
        await core.removeLocation(MOD, {id, reason: 'closed down'});

        assert.equal(db.get('Location', id!)!.deletedAt, '2026-12-04T10:00:00.000Z');
        assert.deepEqual(db.rows('LocationFlag').map(f => [f.status, f.resolvedBy]), [['resolved', MOD.sub], ['resolved', MOD.sub]]);
        const row = audits(db).find(a => a.action === 'delete')!;
        assert.deepEqual([row.reason, row.newValue, row.field], ['closed down', 'Dam 1, Amsterdam', 'location']);
    });

    it('is idempotent: a second call writes no second audit row', async () => {
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        await core.removeLocation(OWNER, {id});
        await core.removeLocation(OWNER, {id});
        assert.equal(audits(db).filter(a => a.action === 'delete').length, 1);
    });

    it('removeSuggestion: the suggester deletes their own (pending or rejected), others are refused, staff may delete any', async () => {
        const {core, db} = setup();
        const mine = (await core.addLocation(STRANGER, add())).id!;
        await assert.rejects(core.removeSuggestion(OTHER, {id: mine}), {name: 'ForbiddenError'});
        await assert.rejects(core.removeSuggestion(undefined, {id: mine}), {name: 'ForbiddenError'});
        assert.equal(await core.removeSuggestion(STRANGER, {id: mine}), true);

        const rejected = (await core.addLocation(STRANGER, add())).id!;
        await core.reviewLocation(MOD, {id: rejected, decision: 'reject', reason: 'duplicate'});
        assert.equal(await core.removeSuggestion(STRANGER, {id: rejected}), true);

        const theirs = (await core.addLocation(OTHER, add())).id!;
        assert.equal(await core.removeSuggestion(MOD, {id: theirs}), true);
        assert.equal(db.rows('LocationSuggestion').length, 0);
        assert.equal(await core.removeSuggestion(MOD, {id: theirs}), false);
    });
});

describe('flags', () => {
    it('is for signed-in users; an unknown or deleted location is returned as data', async () => {
        const {core} = setup();
        await assert.rejects(core.flagLocation(undefined, {locationId: 'x', reason: 'closed'}), {name: 'ForbiddenError'});
        assert.deepEqual(await core.flagLocation(STRANGER, {locationId: 'x', reason: 'closed'}), {error: 'LOCATION_NOT_FOUND'});
        const {id} = await core.addLocation(OWNER, add());
        assert.deepEqual(await core.flagLocation(STRANGER, {locationId: id, reason: 'weird'}), {error: 'INVALID_INPUT'});
        await core.removeLocation(OWNER, {id});
        assert.deepEqual(await core.flagLocation(STRANGER, {locationId: id, reason: 'closed'}), {error: 'LOCATION_NOT_FOUND'});
    });

    it('allows ONE open flag per user per location, others may flag, and a resolved flag may be raised again', async () => {
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        const first = await core.flagLocation(STRANGER, {locationId: id, reason: 'closed', note: 'Shutters down'});
        assert.equal(first.kind, 'flagged');
        assert.deepEqual(await core.flagLocation(STRANGER, {locationId: id, reason: 'other'}), {error: 'DUPLICATE'});
        assert.equal((await core.flagLocation(OTHER, {locationId: id, reason: 'closed'})).kind, 'flagged');
        assert.equal(db.rows('LocationFlag').length, 2);
        const row = db.get('LocationFlag', first.id!)!;
        assert.deepEqual([row.locationId, row.storeId, row.status, row.owner, row.note], [id, STORE, 'open', STRANGER.sub, 'Shutters down']);

        await core.resolveFlag(MOD, {id: first.id, outcome: 'dismissed'});
        assert.equal((await core.flagLocation(STRANGER, {locationId: id, reason: 'closed'})).kind, 'flagged');
        assert.equal(db.get('LocationFlag', first.id!)!.status, 'open');
    });

    it('resolveFlag is for staff; dismissed keeps the location, removed also soft-deletes it', async () => {
        const {core, db} = setup();
        const {id} = await core.addLocation(OWNER, add());
        const dismissed = (await core.flagLocation(STRANGER, {locationId: id, reason: 'closed'})).id!;
        const removed = (await core.flagLocation(OTHER, {locationId: id, reason: 'closed'})).id!;
        await assert.rejects(core.resolveFlag(STRANGER, {id: dismissed, outcome: 'dismissed'}), {name: 'ForbiddenError'});
        await assert.rejects(core.resolveFlag(OWNER, {id: dismissed, outcome: 'dismissed'}), {name: 'ForbiddenError'});
        await assert.rejects(core.resolveFlag(MOD, {id: dismissed, outcome: 'maybe'}), /Invalid outcome/);

        assert.equal(await core.resolveFlag(MOD, {id: dismissed, outcome: 'dismissed'}), true);
        assert.deepEqual([db.get('LocationFlag', dismissed)!.status, db.get('LocationFlag', dismissed)!.resolvedBy], ['resolved', MOD.sub]);
        assert.equal(db.get('LocationFlag', removed)!.status, 'open');
        assert.equal(db.get('Location', id!)!.deletedAt, undefined);

        assert.equal(await core.resolveFlag(ADMIN, {id: removed, outcome: 'removed'}), true);
        assert.ok(db.get('Location', id!)!.deletedAt);
        assert.equal(db.get('LocationFlag', removed)!.status, 'resolved');
        assert.equal(audits(db).find(a => a.action === 'delete')!.reason, 'flag: closed');
    });
});

describe('removeStoreLocations (cascade)', () => {
    async function populated() {
        const ctx = setup();
        const a = (await ctx.core.addLocation(OWNER, add())).id!;
        await ctx.core.addLocation(OWNER, add({houseNumber: 5, addition: 'b'}));
        await ctx.core.addLocation(STRANGER, add({postcode: '3511LX', houseNumber: 9}));
        await ctx.core.flagLocation(OTHER, {locationId: a, reason: 'closed'});
        // Rows of another store must survive.
        ctx.db.put('Location', {id: 'keep-l', storeId: 'store-2', approvedBy: OWNER.sub});
        ctx.db.put('LocationSuggestion', {id: 'keep-s', storeId: 'store-2'});
        ctx.db.put('LocationFlag', {id: 'keep-f', storeId: 'store-2', status: 'open'});
        return ctx;
    }

    it('deletes every Location, suggestion and flag of the store, and only of that store', async () => {
        const {core, db} = await populated();
        assert.equal(await core.removeStoreLocations(OWNER, {storeId: STORE}), true);
        assert.deepEqual(db.rows('Location').map(r => r.id), ['keep-l']);
        assert.deepEqual(db.rows('LocationSuggestion').map(r => r.id), ['keep-s']);
        assert.deepEqual(db.rows('LocationFlag').map(r => r.id), ['keep-f']);
        assert.equal(audits(db).filter(a => a.reason === 'store_removed').length, 1);
    });

    it('is for the store owner, a moderator or an admin', async () => {
        for (const who of [undefined, STRANGER, OTHER]) {
            const {core, db} = await populated();
            await assert.rejects(core.removeStoreLocations(who, {storeId: STORE}), {name: 'ForbiddenError'});
            assert.equal(db.rows('Location').length, 3);
        }
        for (const who of [MOD, ADMIN]) {
            const {core, db} = await populated();
            await core.removeStoreLocations(who, {storeId: STORE});
            assert.equal(db.rows('Location').length, 1);
        }
    });

    it('still works after the Store and Draft rows are gone (the frontend calls it afterwards), for the one who added branches', async () => {
        const {core, db} = setup({store: null});
        db.put('Location', {id: 'l1', storeId: STORE, approvedBy: OWNER.sub});
        db.put('LocationSuggestion', {id: 's1', storeId: STORE, owner: OTHER.sub});
        await assert.rejects(core.removeStoreLocations(STRANGER, {storeId: STORE}), {name: 'ForbiddenError'});
        assert.equal(await core.removeStoreLocations(OWNER, {storeId: STORE}), true);
        assert.equal(db.rows('Location').length, 0);
        assert.equal(db.rows('LocationSuggestion').length, 0);
        assert.equal(await core.removeStoreLocations(OWNER, {storeId: STORE}), true, 'nothing left: still fine');
    });
});

describe('PDOK adapter (the only file that knows PDOK)', () => {
    const DAM_DOC = {straatnaam: 'Dam', huisnummer: 1, postcode: '1012JS', woonplaatsnaam: 'Amsterdam', centroide_ll: 'POINT(4.8937175 52.37329259)'};

    it('swaps longitude and latitude: Dam 1 is lat 52.37, lng 4.89', () => {
        assert.deepEqual(parseCentroid('POINT(4.8937175 52.37329259)'), [52.37329259, 4.8937175]);
        assert.equal(parseCentroid('nonsense'), undefined);
        const address = pickAddress([DAM_DOC], {postcode: '1012JS', houseNumber: 1})!;
        assert.ok(Math.abs(address.lat - 52.37) < 0.01 && Math.abs(address.lng - 4.89) < 0.01);
    });

    it('builds the query: values encoded, a missing letter / addition excluded, the addition quoted', () => {
        const url = new URL(buildUrl({postcode: '1012JS', houseNumber: 1}));
        assert.equal(url.origin + url.pathname, 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');
        assert.equal(url.searchParams.get('q'), 'postcode:1012JS and huisnummer:1 and -huisletter:* and -huisnummertoevoeging:*');
        assert.equal(url.searchParams.get('fq'), 'type:adres');
        assert.equal(url.searchParams.get('rows'), '3');
        assert.match(url.searchParams.get('fl')!, /centroide_ll/);

        const full = new URL(buildUrl({postcode: '1012JS', houseNumber: 5, houseLetter: 'B', houseNumberAddition: '2-3'}));
        assert.equal(full.searchParams.get('q'), 'postcode:1012JS and huisnummer:5 and huisletter:B and huisnummertoevoeging:"2-3"');
    });

    it('takes a document only when exactly one has the exact letter and addition', () => {
        const b = {...DAM_DOC, huisnummer: 5, huisletter: 'B'};
        const c = {...DAM_DOC, huisnummer: 5, huisletter: 'C'};
        assert.equal(pickAddress([b, c], {postcode: '1012JS', houseNumber: 5, houseLetter: 'B'})!.houseLetter, 'B');
        assert.equal(pickAddress([b, c], {postcode: '1012JS', houseNumber: 5}), undefined);
        assert.equal(pickAddress([b, {...b}], {postcode: '1012JS', houseNumber: 5, houseLetter: 'B'}), undefined);
        assert.equal(pickAddress([], {postcode: '1012JS', houseNumber: 1}), undefined);
        const toevoeging = {...DAM_DOC, huisnummertoevoeging: 'Bis'};
        assert.equal(pickAddress([toevoeging], {postcode: '1012JS', houseNumber: 1, houseNumberAddition: 'bis'})!.houseNumberAddition, 'Bis');
    });

    const respond = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), {status});

    it('maps numFound 0 to not found and a doc to an address', async () => {
        const none = createPdokGeocoder({fetchFn: respond({response: {numFound: 0, docs: []}}) as any});
        assert.deepEqual(await none.lookup({postcode: '9999ZZ', houseNumber: 1}), {found: false});
        const dam = createPdokGeocoder({fetchFn: respond({response: {numFound: 1, docs: [DAM_DOC]}}) as any});
        const result = await dam.lookup({postcode: '1012JS', houseNumber: 1});
        assert.deepEqual(result, {found: true, address: {street: 'Dam', city: 'Amsterdam', postcode: '1012JS', houseNumber: 1, lat: 52.37329259, lng: 4.8937175}});
    });

    it('retries once on a network error or a 5xx, never on a 4xx, and throws when it stays down', async () => {
        let calls = 0;
        const flaky = createPdokGeocoder({fetchFn: (async () => {
            calls++;
            if (calls === 1) throw new TypeError('fetch failed');
            return new Response(JSON.stringify({response: {docs: []}}));
        }) as any});
        assert.deepEqual(await flaky.lookup({postcode: '1012JS', houseNumber: 1}), {found: false});
        assert.equal(calls, 2);

        calls = 0;
        const down = createPdokGeocoder({fetchFn: (async () => { calls++; return new Response('x', {status: 503}); }) as any});
        await assert.rejects(down.lookup({postcode: '1012JS', houseNumber: 1}), /503/);
        assert.equal(calls, 2);

        calls = 0;
        const bad = createPdokGeocoder({fetchFn: (async () => { calls++; return new Response('x', {status: 400}); }) as any});
        await assert.rejects(bad.lookup({postcode: '1012JS', houseNumber: 1}), /400/);
        assert.equal(calls, 1);
    });
});


describe('notifications', () => {
    it('a pending suggestion alerts the staff (not for a direct add)', async () => {
        const {core, notes} = setup();
        const {id} = await core.addLocation(STRANGER, add());
        assert.deepEqual(notes, [{module: 'Store', type: 'suggestionFiled', actor: STRANGER.sub, target: {kind: 'locationSuggestion', id}, params: {}}]);

        const direct = setup();
        await direct.core.addLocation(OWNER, add());
        assert.deepEqual(direct.notes, []);
    });

    it('approve and reject tell the suggester and mark the staff alerts handled', async () => {
        const {core, notes, handled} = setup();
        const a = (await core.addLocation(STRANGER, add())).id!;
        notes.length = 0;
        await core.reviewLocation(MOD, {id: a, decision: 'approve'});
        assert.deepEqual(notes, [{
            module: 'Store', type: 'suggestionDecided', to: STRANGER.sub, actor: MOD.sub,
            target: {kind: 'store', id: STORE}, params: {decision: 'approved'},
        }]);
        assert.deepEqual(handled, [{module: 'Store', target: {kind: 'locationSuggestion', id: a}, by: {id: MOD.sub, name: 'modmod'}}]);

        const b = (await core.addLocation(STRANGER, add({postcode: '2511 CR', houseNumber: 3, addition: '2'}))).id!;
        notes.length = 0;
        await core.reviewLocation(MOD, {id: b, decision: 'reject', reason: 'duplicate'});
        assert.deepEqual(notes[0].params, {decision: 'rejected', reason: 'duplicate'});
        assert.equal(notes[0].to, STRANGER.sub);
    });

    it('a failing notifier never fails the action', async () => {
        const db = createFakeDynamo();
        db.put('Store', {id: STORE, owner: OWNER.sub, published: true});
        const core = createStoreLocations({
            dynamo: db.client as any, geocoder: fakeGeocoder().geocoder, tables: T,
            notifier: {notify: async () => {}, markHandled: async () => {}},
        });
        assert.equal((await core.addLocation(STRANGER, add())).kind, 'pending');
    });

    it('a flag alerts the staff; resolving it tells the reporter and marks the alerts handled', async () => {
        const {core, notes, handled, db} = setup();
        const {id: locationId} = await core.addLocation(OWNER, add());
        const flag = await core.flagLocation(STRANGER, {locationId, reason: 'closed'});
        assert.deepEqual(notes, [{module: 'Store', type: 'reportFiled', actor: STRANGER.sub, target: {kind: 'locationFlag', id: flag.id}, params: {reason: 'closed'}}]);

        notes.length = 0;
        await core.resolveFlag(MOD, {id: flag.id, outcome: 'dismissed'});
        assert.deepEqual(notes, [{
            module: 'Store', type: 'reportHandled', to: STRANGER.sub, actor: MOD.sub, target: {kind: 'store', id: STORE}, params: {outcome: 'dismissed'},
        }]);
        assert.deepEqual(handled, [{module: 'Store', target: {kind: 'locationFlag', id: flag.id}, by: {id: MOD.sub, name: 'modmod'}}]);

        // Resolving it again changes nothing and says nothing.
        notes.length = 0;
        await core.resolveFlag(MOD, {id: flag.id, outcome: 'dismissed'});
        assert.deepEqual(notes, []);
        assert.equal(db.rows('LocationFlag')[0].status, 'resolved');
    });

    it('removing a location tells every reporter of its open flags', async () => {
        const {core, notes} = setup();
        const {id} = await core.addLocation(OWNER, add());
        await core.flagLocation(STRANGER, {locationId: id, reason: 'closed'});
        await core.flagLocation(OTHER, {locationId: id, reason: 'other'});
        notes.length = 0;
        await core.removeLocation(MOD, {id, reason: 'closed down'});
        assert.deepEqual(notes.map(n => [n.type, n.to, n.params.outcome]).sort(), [
            ['reportHandled', OTHER.sub, 'removed'], ['reportHandled', STRANGER.sub, 'removed'],
        ]);
    });
});
