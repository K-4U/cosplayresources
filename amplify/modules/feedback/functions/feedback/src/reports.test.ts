import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {dispatch, OPERATION_NAMES} from './dispatch';
import {
    createFeedback,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    REPORT_OWNER_INDEX,
    REPORT_STATUS_INDEX,
    REPORT_TARGET_INDEX,
    SUGGESTION_OWNER_INDEX,
    SUGGESTION_STATUS_INDEX,
    SUGGESTION_TARGET_INDEX,
} from './core';
import {createStoreTarget} from '#modules/stores/feedback-target';
import {createTipTarget} from '#modules/tips/feedback-target';
import {createCommentTarget} from '#modules/comments/feedback-target';
import {AUDIT_BY_ENTITY_INDEX} from '#modules/comments/comment-moderation';
import type {AdapterFactory, FeedbackTargetAdapter} from './targets/adapter';
import {ForbiddenError} from '#shared/forbidden';
import {LOCATION_STORE_INDEX} from '#modules/stores/address';
import type {Address, AddressQuery, Geocoder} from '#modules/stores/address';

type Item = Record<string, any>;

// ── in-memory DynamoDB (DocumentClient commands, plain values): just the commands and expression shapes the core uses ────────────────────────────────────

const KEYS: Record<string, string[]> = {Draft: ['entityType', 'entityId'], RateLimit: ['pk']};

function createFakeDynamo() {
    const tables = new Map<string, Map<string, Item>>();
    const table = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!;
    const keyOf = (name: string, source: Item) => (KEYS[name] ?? ['id']).map(k => source[k]).join('#');
    const values = (input: any): Item => (input.ExpressionAttributeValues ?? {});
    const nameOf = (input: any, token: string) => input.ExpressionAttributeNames?.[token] ?? token;
    const cancelled = () => Object.assign(new Error('Transaction cancelled'), {name: 'TransactionCanceledException'});

    function holds(input: any, existing: Item | undefined, condition?: string): boolean {
        if (!condition) return true;
        const single = (part: string): boolean => {
            let match = /^attribute_not_exists\((#?\w+)\)$/.exec(part);
            if (match) return !existing || existing[nameOf(input, match[1])] === undefined;
            match = /^attribute_exists\((#?\w+)\)$/.exec(part);
            if (match) return Boolean(existing) && existing![nameOf(input, match[1])] !== undefined;
            match = /^(#?\w+) = (:\w+)$/.exec(part);
            if (match) return Boolean(existing) && existing![nameOf(input, match[1])] === values(input)[match[2]];
            throw new Error(`fake dynamo: unsupported condition ${part}`);
        };
        // `a AND (b OR c)`: the comment moderation guard (owner unchanged, not deleted meanwhile).
        return condition.split(' AND ').every(part => {
            const trimmed = part.trim();
            const group = /^\((.*)\)$/.exec(trimmed);
            return (group ? group[1].split(' OR ') : [trimmed]).some(alternative => single(alternative.trim()));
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
            case 'GetCommand': {
                const found = table(input.TableName).get(keyOf(input.TableName, input.Key));
                return found ? {Item: structuredClone(found)} : {};
            }
            case 'UpdateCommand': {
                const key = keyOf(input.TableName, input.Key);
                const existing = table(input.TableName).get(key);
                if (!holds(input, existing, input.ConditionExpression)) {
                    throw Object.assign(new Error('The conditional request failed'), {name: 'ConditionalCheckFailedException'});
                }
                const next = applyUpdate(input, existing ?? {...input.Key});
                table(input.TableName).set(key, next);
                return {Attributes: structuredClone(next)};
            }
            case 'QueryCommand': {
                if (input.IndexName === AUDIT_BY_ENTITY_INDEX) {
                    const [, name, value] = /^(#?\w+) = (:\w+)$/.exec(input.KeyConditionExpression)!;
                    return {Items: [...table(input.TableName).values()].filter(row => row[nameOf(input, name)] === values(input)[value]).map(row => structuredClone(row))};
                }
                if (input.IndexName === LOCATION_STORE_INDEX) {
                    const storeId = values(input)[':storeId'];
                    return {Items: [...table(input.TableName).values()].filter(row => row.storeId === storeId).map(row => structuredClone(row))};
                }
                const known = [REPORT_TARGET_INDEX, SUGGESTION_TARGET_INDEX, REPORT_OWNER_INDEX, SUGGESTION_OWNER_INDEX, REPORT_STATUS_INDEX, SUGGESTION_STATUS_INDEX];
                assert.ok(known.includes(input.IndexName), `unknown index ${input.IndexName}`);
                const [, keyName, keyValue] = /^(#?\w+) = (:\w+)$/.exec(input.KeyConditionExpression)!;
                return {Items: [...table(input.TableName).values()]
                    .filter(row => row[nameOf(input, keyName)] === values(input)[keyValue] && (!input.FilterExpression || matches(input, row)))
                    .map(row => structuredClone(row))};
            }
            case 'ScanCommand':
                return {Items: [...table(input.TableName).values()].filter(row => matches(input, row)).map(row => structuredClone(row))};
            case 'TransactWriteCommand': {
                const steps = input.TransactItems as any[];
                for (const step of steps) {
                    const [kind, spec] = Object.entries(step)[0] as [string, any];
                    const key = kind === 'Put' ? keyOf(spec.TableName, spec.Item) : keyOf(spec.TableName, spec.Key);
                    if (!holds(spec, table(spec.TableName).get(key), spec.ConditionExpression)) throw cancelled();
                }
                for (const step of steps) {
                    const [kind, spec] = Object.entries(step)[0] as [string, any];
                    if (kind === 'Put') table(spec.TableName).set(keyOf(spec.TableName, spec.Item), structuredClone(spec.Item));
                    else if (kind === 'Delete') table(spec.TableName).delete(keyOf(spec.TableName, spec.Key));
                    else {
                        const key = keyOf(spec.TableName, spec.Key);
                        table(spec.TableName).set(key, applyUpdate(spec, table(spec.TableName).get(key)!));
                    }
                }
                return {};
            }
        }
        throw new Error(`fake dynamo: unsupported command ${command.constructor.name}`);
    }

    return {
        client: {send: async (command: any) => run(command)},
        put: (name: string, item: Item) => { table(name).set(keyOf(name, item), item); },
        rows: (name: string) => [...table(name).values()],
        get: (name: string, id: string) => table(name).get(id),
        remove: (name: string, id: string) => { table(name).delete(id); },
        draft: (storeId: string) => table('Draft').get(`Store#${storeId}`),
    };
}

// ── fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────

const STORE = 'store-1';
const OTHER_STORE = 'store-2';
const OWNER = {sub: 'owner-sub', claims: {nickname: 'Owny'}, groups: ['User']};
const STRANGER = {sub: 'stranger-sub', groups: ['User']};
const MOD = {sub: 'mod-sub', claims: {preferred_username: 'modmod'}, groups: ['Moderator']};
const ADMIN = {sub: 'admin-sub', groups: ['Admin']};

/** A deterministic PDOK: the addresses it knows are the only ones it finds. */
const DAM: Address = {street: 'Dam', city: 'Amsterdam', postcode: '1012JS', houseNumber: 1, lat: 52.37329259, lng: 4.8937175};
const MARKT: Address = {street: 'Markt', city: 'Utrecht', postcode: '3511LX', houseNumber: 9, houseLetter: 'A', lat: 52.09, lng: 5.12};
const KNOWN: Address[] = [DAM, MARKT];

function fakeGeocoder() {
    const calls: AddressQuery[] = [];
    let failing = false;
    const geocoder: Geocoder = {
        async lookup(query) {
            calls.push(query);
            if (failing) throw new Error('PDOK is down');
            const found = KNOWN.find(a => a.postcode === query.postcode && a.houseNumber === query.houseNumber
                && a.houseLetter === query.houseLetter && a.houseNumberAddition === query.houseNumberAddition);
            return found ? {found: true as const, address: found} : {found: false as const};
        },
    };
    return {geocoder, calls, fail: () => { failing = true; }};
}

const T = {report: 'Report', suggestion: 'Suggestion', audit: 'AuditLog', rateLimit: 'RateLimit'};

const LIVE_STORE = {
    id: STORE, name: 'Shop', url: 'https://shop.example', description: 'Old text', owner: OWNER.sub, published: true,
    priceRange: 'budget', paymentMethods: ['ideal'], tagIds: ['t1'], customerServiceLanguages: ['nl'], shipFrom: ['eu'],
};

function setup(opts: { store?: Item | null; draft?: Item | null; at?: string; banned?: string[]; extraAdapters?: AdapterFactory[] } = {}) {
    const db = createFakeDynamo();
    if (opts.store !== null) db.put('Store', opts.store ?? LIVE_STORE);
    db.put('Store', {id: OTHER_STORE, name: 'Other', owner: 'someone', published: true});
    if (opts.draft) db.put('Draft', opts.draft);
    let clock = new Date(opts.at ?? '2026-12-04T10:00:00.000Z');
    let n = 0;
    const notes: any[] = [];
    const handled: any[] = [];
    const geo = fakeGeocoder();
    const website = {refreshed: [] as string[], screenshots: [] as string[], purged: [] as string[], favicon: 'https://shop.example/new.ico' as string | undefined};
    const core = createFeedback({
        dynamo: db.client as any, tables: T,
        notifier: {notify: async request => { notes.push(request); }, markHandled: async request => { handled.push(request); }},
        adapters: [createStoreTarget({
            tables: {store: 'Store', draft: 'Draft', location: 'Location'},
            geocoder: geo.geocoder,
            website: {
                fetchFavicon: async url => { website.refreshed.push(url); return website.favicon; },
                retakeScreenshot: async storeId => { website.screenshots.push(storeId); },
                purgeScreenshot: async storeId => { website.purged.push(storeId); },
            },
        }), ...(opts.extraAdapters ?? [])],
        mayContribute: async sub => !opts.banned?.includes(sub),
        now: () => clock, newId: () => `id-${++n}`,
    });
    return {core, db, notes, handled, website, geo, setClock: (iso: string) => { clock = new Date(iso); }};
}

const report = (extra: Item = {}) => ({targetModule: 'Store', targetId: STORE, reason: 'closed', ...extra});
const suggest = (field: string, value: unknown, extra: Item = {}) => ({targetModule: 'Store', targetId: STORE, field, proposedValue: JSON.stringify(value), ...extra});
/** A report row as the core stores it. */
const reportRow = (id: string, targetId: string, owner: string, extra: Item = {}) => ({id, targetModule: 'Store', targetId, status: 'open', owner, ...extra});
const types = (notes: any[]) => notes.map(note => note.type);

describe('feedback: reportTarget', () => {
    it('refuses guests and callers without a sub', async () => {
        const {core} = setup();
        await assert.rejects(core.reportTarget(undefined, report()), ForbiddenError);
        await assert.rejects(core.reportTarget({groups: []}, report()), ForbiddenError);
    });

    it('refuses a person the ban seam turned away', async () => {
        const {core} = setup({banned: [STRANGER.sub]});
        await assert.rejects(core.reportTarget(STRANGER, report()), ForbiddenError);
    });

    it('validates reason, note and the duplicate target', async () => {
        const {core} = setup();
        for (const args of [
            report({reason: 'nope'}), report({note: 'x'.repeat(301)}), report({targetId: ''}),
            report({reason: 'duplicate'}), report({reason: 'duplicate', relatedTargetId: STORE}),
            report({reason: 'duplicate', relatedTargetId: 'ghost'}),
        ]) assert.deepEqual(await core.reportTarget(STRANGER, args), {error: 'INVALID_INPUT'});
    });

    it('stores the report and alerts staff without telling the owner', async () => {
        const {core, db, notes} = setup();
        const result = await core.reportTarget(STRANGER, report({note: ' It closed '}));
        assert.deepEqual(result, {id: 'id-1'});
        const row = db.get('Report', 'id-1')!;
        assert.equal(row.status, 'open');
        assert.equal(row.owner, STRANGER.sub);
        assert.equal(row.note, 'It closed');
        assert.deepEqual(types(notes), ['reportFiled']);
    });

    it('refuses reports by the store owner', async () => {
        const {core, notes} = setup();
        assert.deepEqual(await core.reportTarget(OWNER, report()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(types(notes), []);
    });

    it('refuses suggestions by the store owner and only alerts staff about other suggestions', async () => {
        const {core, notes} = setup();
        assert.deepEqual(await core.suggestEdit(OWNER, suggest('name', 'Updated')), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(types(notes), []);
        assert.ok((await core.suggestEdit(STRANGER, suggest('name', 'Updated'))).id);
        assert.deepEqual(types(notes), ['suggestionFiled']);
    });

    it('keeps a duplicate report pointing at the other store', async () => {
        const {core, db} = setup();
        await core.reportTarget(STRANGER, report({reason: 'duplicate', relatedTargetId: OTHER_STORE}));
        assert.equal(db.get('Report', 'id-1')!.relatedTargetId, OTHER_STORE);
    });

    it('hides unknown, deleted and offline stores from strangers, but not from staff', async () => {
        for (const store of [null, {...LIVE_STORE, deletedAt: 'x'}, {...LIVE_STORE, published: false}]) {
            const {core} = setup({store});
            assert.deepEqual(await core.reportTarget(STRANGER, report()), {error: 'TARGET_NOT_FOUND'});
        }
        const {core} = setup({store: {...LIVE_STORE, published: false}});
        assert.deepEqual(await core.reportTarget(MOD, report()), {id: 'id-1'});
    });

    it('says NO_CHANGE for a closed or website_dead report that would change nothing', async () => {
        const {core} = setup({store: {...LIVE_STORE, closedAt: 'x', websiteDownAt: 'y'}});
        assert.deepEqual(await core.reportTarget(STRANGER, report()), {error: 'NO_CHANGE'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'website_dead'})), {error: 'NO_CHANGE'});
        const {url: _url, ...withoutWebsite} = LIVE_STORE;
        const noWebsite = setup({store: withoutWebsite});
        assert.deepEqual(await noWebsite.core.reportTarget(STRANGER, report({reason: 'website_dead'})), {error: 'NO_CHANGE'});
    });

    it('allows several open reports on one store from one person (the cap is per person)', async () => {
        const {core} = setup();
        assert.deepEqual(await core.reportTarget(STRANGER, report()), {id: 'id-1'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'scam'})), {id: 'id-2'});
    });

    it('caps open items per person, except for staff', async () => {
        const {core, db} = setup();
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('Report', reportRow(`old-${i}`, OTHER_STORE, STRANGER.sub));
        assert.deepEqual(await core.reportTarget(STRANGER, report()), {error: 'TOO_MANY_OPEN'});
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('Report', reportRow(`staff-${i}`, OTHER_STORE, MOD.sub));
        assert.deepEqual(await core.reportTarget(MOD, report()), {id: 'id-1'});
    });

    it('limits sends per hour and starts over the next hour', async () => {
        const {core, setClock} = setup();
        for (let i = 0; i < MAX_SENDS_PER_HOUR; i++) assert.ok((await core.reportTarget(MOD, report())).id);
        assert.deepEqual(await core.reportTarget(MOD, report()), {error: 'RATE_LIMITED', retryAfter: 3600});
        setClock('2026-12-04T11:00:01.000Z');
        assert.ok((await core.reportTarget(MOD, report())).id);
    });
});

describe('feedback: suggestEdit', () => {
    it('validates the field, the value shape and the note', async () => {
        const {core} = setup();
        for (const args of [
            suggest('colour', 'red'), suggest('name', ''), suggest('name', 'x'.repeat(121)), suggest('name', 5),
            suggest('tags', []), suggest('paymentMethods', []), suggest('shipFrom', 'eu'), suggest('shipFrom', ['mars']), suggest('priceRange', 'cheap'), suggest('url', 'not a url'),
            suggest('name', 'New', {note: 'x'.repeat(301)}),
        ]) assert.deepEqual(await core.suggestEdit(STRANGER, args), {error: 'INVALID_INPUT'}, JSON.stringify(args));
    });

    it('stores the proposal and alerts staff only', async () => {
        const {core, db, notes} = setup();
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('name', ' New name ')), {id: 'id-1'});
        const row = db.get('Suggestion', 'id-1')!;
        assert.equal(JSON.parse(row.proposedValue), 'New name');
        assert.equal(JSON.parse(row.baseValue), 'Shop');
        assert.equal(row.status, 'open');
        assert.deepEqual(types(notes), ['suggestionFiled']);
    });

    it('normalises a website like the editor does, and refuses an unusable one', async () => {
        const {core, db} = setup();
        await core.suggestEdit(STRANGER, suggest('url', 'new-shop.example'));
        assert.equal(JSON.parse(db.get('Suggestion', 'id-1')!.proposedValue), 'https://new-shop.example');
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('url', 'localhost')), {error: 'INVALID_INPUT'});
    });

    it('says NO_CHANGE when the value is what the store already says (lists ignore order)', async () => {
        const {core} = setup({store: {...LIVE_STORE, shipFrom: ['eu', 'china']}});
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('name', 'Shop')), {error: 'NO_CHANGE'});
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('shipFrom', ['china', 'eu'])), {error: 'NO_CHANGE'});
    });

    it('lets a person clear an option, and a list gets its duplicates dropped', async () => {
        const {core, db} = setup();
        assert.ok((await core.suggestEdit(STRANGER, suggest('priceRange', null))).id);
        assert.ok((await core.suggestEdit(STRANGER, suggest('languages', ['en', 'en', 'nl']))).id);
        assert.deepEqual(JSON.parse(db.get('Suggestion', 'id-2')!.proposedValue), ['en', 'nl']);
    });

    it('replaces the same person\'s open suggestion for the same field, not other people\'s or other fields', async () => {
        const {core, db} = setup();
        await core.suggestEdit(STRANGER, suggest('name', 'First'));
        await core.suggestEdit(STRANGER, suggest('description', 'Other field'));
        await core.suggestEdit(MOD, suggest('name', 'Staff name'));
        await core.suggestEdit(STRANGER, suggest('name', 'Second'));
        const names = db.rows('Suggestion').filter(row => row.field === 'name').map(row => JSON.parse(row.proposedValue)).sort();
        assert.deepEqual(names, ['Second', 'Staff name']);
        assert.equal(db.rows('Suggestion').length, 3);
    });
});

describe('feedback: decideReport', () => {
    async function filed(reason: string, extra: Item = {}, opts: Parameters<typeof setup>[0] = {}) {
        const ctx = setup(opts);
        const {id} = await ctx.core.reportTarget(STRANGER, report({reason, ...extra}));
        ctx.notes.length = 0;
        return {...ctx, id: id!};
    }

    it('only staff may decide', async () => {
        const {core, id} = await filed('closed');
        await assert.rejects(core.decideReport(STRANGER, {id, decision: 'confirm'}), ForbiddenError);
        await assert.rejects(core.decideReport(OWNER, {id, decision: 'confirm'}), ForbiddenError);
        await assert.rejects(core.decideReport(undefined, {id, decision: 'confirm'}), ForbiddenError);
    });

    it('a Draft-only owner cannot decide reports either', async () => {
        const {core, id} = await filed('closed', {}, {store: {...LIVE_STORE, owner: 'someone'}, draft: {entityType: 'Store', entityId: STORE, owner: OWNER.sub, payload: '{}'}});
        await assert.rejects(core.decideReport(OWNER, {id, decision: 'dismiss'}), ForbiddenError);
    });

    it('staff may review reports even when they own the store', async () => {
        const {core, id} = await filed('other', {}, {store: {...LIVE_STORE, owner: MOD.sub}});
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE})).map(item => item.id), [id]);
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'dismiss'}), {id});
    });

    it('confirming "closed" marks the store closed (and keeps it published), audits it and tells the author and the owner', async () => {
        const {core, db, id, notes, handled} = await filed('closed');
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', note: 'Checked'}), {id});
        const store = db.get('Store', STORE)!;
        assert.equal(store.closedAt, '2026-12-04T10:00:00.000Z');
        assert.equal(store.published, true);
        const row = db.get('Report', id)!;
        assert.deepEqual([row.status, row.decidedBy, row.decisionNote], ['confirmed', MOD.sub, 'Checked']);
        assert.deepEqual(db.rows('AuditLog').map(audit => [audit.entityId, audit.field, audit.actorId]), [[STORE, 'closedAt', MOD.sub]]);
        assert.deepEqual(types(notes).sort(), ['reportDecided', 'storeClosed']);
        assert.deepEqual(notes.find(note => note.type === 'reportDecided').params, {outcome: 'confirmed'});
        assert.deepEqual(handled, [{module: 'Store', target: {kind: 'report', id}, by: {id: MOD.sub, name: 'modmod'}}]);
    });

    it('confirming "website_dead" sets the marker and hides nothing', async () => {
        const {core, db, id} = await filed('website_dead');
        await core.decideReport(MOD, {id, decision: 'confirm'});
        assert.equal(db.get('Store', STORE)!.websiteDownAt, '2026-12-04T10:00:00.000Z');
        assert.equal(db.get('Store', STORE)!.published, true);
    });

    it('confirming "other" only resolves and logs the report', async () => {
        const {core, db, id} = await filed('other');
        await core.decideReport(MOD, {id, decision: 'confirm'});
        assert.equal(db.get('Report', id)!.status, 'confirmed');
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.equal(db.get('Store', STORE)!.published, true);
    });

    it('confirming a duplicate by a moderator unpublishes with the reason, note and the other store, and tells the owner why', async () => {
        const {core, db, id, notes} = await filed('duplicate', {relatedTargetId: OTHER_STORE});
        await core.decideReport(MOD, {id, decision: 'confirm', note: 'Same shop'});
        const store = db.get('Store', STORE)!;
        assert.deepEqual(
            [store.published, store.unpublishedReason, store.unpublishedNote, store.duplicateOfStoreId, store.unpublishedAt],
            [false, 'duplicate', 'Same shop', OTHER_STORE, '2026-12-04T10:00:00.000Z'],
        );
        const unpublished = notes.find(note => note.type === 'unpublished');
        assert.equal(unpublished.to, OWNER.sub);
        assert.deepEqual(unpublished.params, {reason: 'duplicate'});
    });

    describe('a screenshot report', () => {
        const WITH_SCREENSHOT = {...LIVE_STORE, screenshotKey: `screenshots/${STORE}.jpg`, screenshotFailedAt: '2026-01-01T00:00:00.000Z'};

        it('can only be filed on a store that has a screenshot', async () => {
            const {core} = setup();
            assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'screenshot'})), {error: 'NO_CHANGE'});
        });

        it('confirming with a removal reason removes the screenshot in one transaction, audits it and purges the file', async () => {
            const {core, db, website, id} = await filed('screenshot', {}, {store: WITH_SCREENSHOT});

            assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'bad_capture'}), {id});

            const store = db.get('Store', STORE)!;
            assert.deepEqual(
                [store.screenshotKey, store.screenshotFailedAt, store.screenshotRemovedReason, store.lastModifiedBy],
                [undefined, undefined, 'bad_capture', MOD.sub],
            );
            assert.ok(store.screenshotRemovedAt);
            assert.deepEqual(db.rows('AuditLog').map(audit => [audit.entityId, audit.field, audit.actorId, audit.reason]), [[STORE, 'screenshotRemovedAt', MOD.sub, 'bad_capture']]);
            assert.deepEqual(website.purged, [STORE]);
        });

        it('confirming without an action only records the decision', async () => {
            const {core, db, website, id} = await filed('screenshot', {}, {store: WITH_SCREENSHOT});

            assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {id});

            assert.equal(db.get('Store', STORE)!.screenshotKey, WITH_SCREENSHOT.screenshotKey);
            assert.equal(db.get('Store', STORE)!.screenshotRemovedAt, undefined);
            assert.deepEqual(website.purged, []);
        });

        it('refuses an action of another kind (an unpublish reason, a branch action)', async () => {
            const {core, db, id} = await filed('screenshot', {}, {store: WITH_SCREENSHOT});

            assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'scam'}), {error: 'INVALID_INPUT'});
            assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete_branch'}), {error: 'INVALID_INPUT'});
            assert.equal(db.get('Store', STORE)!.screenshotRemovedAt, undefined);
        });
    });

    it('the moderator may pick another reason than the report\'s', async () => {
        const {core, db, id} = await filed('scam');
        await core.decideReport(ADMIN, {id, decision: 'confirm', action: 'not_a_store'});
        assert.equal(db.get('Store', STORE)!.unpublishedReason, 'not_a_store');
    });

    it('an owner cannot confirm a scam report on their own store', async () => {
        const {core, db, id, notes} = await filed('scam', {}, {store: {...LIVE_STORE, unpublishedReason: 'duplicate', unpublishedNote: 'stale'}});
        await assert.rejects(core.decideReport(OWNER, {id, decision: 'confirm'}), ForbiddenError);
        const store = db.get('Store', STORE)!;
        assert.equal(store.published, true);
        assert.equal(store.unpublishedReason, 'duplicate');
        assert.equal(store.unpublishedNote, 'stale');
        assert.ok(!types(notes).includes('unpublished'));
    });

    it('dismissing changes nothing on the store and tells the author', async () => {
        const {core, db, id, notes} = await filed('closed');
        await core.decideReport(MOD, {id, decision: 'dismiss', note: 'We are open'});
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.equal(db.get('Report', id)!.status, 'dismissed');
        assert.deepEqual(notes.map(note => [note.type, note.params]), [['reportDecided', {outcome: 'dismissed'}]]);
    });

    it('the first decision wins', async () => {
        const {core, id} = await filed('closed');
        assert.deepEqual(await core.decideReport(ADMIN, {id, decision: 'dismiss'}), {id});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {error: 'ALREADY_DECIDED'});
    });

    it('refuses bad input and unknown reports as data', async () => {
        const {core, id} = await filed('closed');
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'maybe'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', note: 'x'.repeat(301)}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id: 'ghost', decision: 'confirm'}), {error: 'NOT_FOUND'});
    });

    it('confirming a report of a store that is gone only records it', async () => {
        const {core, db, id} = await filed('closed');
        db.put('Store', {...LIVE_STORE, deletedAt: 'x'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {id});
    });

    it('dismissing a report of a store that is gone works', async () => {
        const {core, db, id} = await filed('closed');
        db.put('Store', {...LIVE_STORE, deletedAt: 'x'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'dismiss'}), {id});
    });
});

describe('feedback: decideSuggestion', () => {
    const DRAFT = (payload: Item, extra: Item = {}) => ({
        entityType: 'Store', entityId: STORE, owner: OWNER.sub, updatedAt: '2026-12-01T00:00:00.000Z', payload: JSON.stringify(payload), ...extra,
    });

    async function suggested(field: string, value: unknown, opts: Parameters<typeof setup>[0] = {}) {
        const ctx = setup(opts);
        const {id} = await ctx.core.suggestEdit(STRANGER, suggest(field, value));
        ctx.notes.length = 0;
        return {...ctx, id: id!};
    }

    it('only staff may decide', async () => {
        const {core, id} = await suggested('name', 'New');
        await assert.rejects(core.decideSuggestion(STRANGER, {id, decision: 'accept'}), ForbiddenError);
        await assert.rejects(core.decideSuggestion(OWNER, {id, decision: 'accept'}), ForbiddenError);
    });

    it('accepting writes the live field at once, audits old and new, and tells the author', async () => {
        const {core, db, id, notes, handled} = await suggested('name', 'New name');
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {id});
        assert.equal(db.get('Store', STORE)!.name, 'New name');
        assert.equal(db.get('Suggestion', id)!.status, 'accepted');
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit.field, audit.oldValue, audit.newValue, audit.targetUserId], ['name', 'Shop', 'New name', STRANGER.sub]);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['suggestionDecided', STRANGER.sub, {decision: 'accepted', field: 'name'}]]);
        assert.equal(handled.length, 1);
    });

    it('maps the field names to the store attributes (languages, tags) and clears an emptied option', async () => {
        const languages = await suggested('languages', ['en']);
        await languages.core.decideSuggestion(MOD, {id: languages.id, decision: 'accept'});
        assert.deepEqual(languages.db.get('Store', STORE)!.customerServiceLanguages, ['en']);
        const tags = await suggested('tags', ['t1', 't2']);
        await tags.core.decideSuggestion(MOD, {id: tags.id, decision: 'accept'});
        assert.deepEqual(tags.db.get('Store', STORE)!.tagIds, ['t1', 't2']);
        const price = await suggested('priceRange', null);
        await price.core.decideSuggestion(MOD, {id: price.id, decision: 'accept'});
        assert.equal(price.db.get('Store', STORE)!.priceRange, undefined);
    });

    it('patches an untouched draft field so the next Publish does not undo it', async () => {
        const {core, db, id} = await suggested('description', 'Better text', {draft: DRAFT({name: 'Shop', description: 'Old text'})});
        await core.decideSuggestion(MOD, {id, decision: 'accept'});
        assert.equal(JSON.parse(db.draft(STORE)!.payload).description, 'Better text');
        assert.equal(db.draft(STORE)!.conflictFields, undefined);
    });

    it('keeps the draft\'s own value when the owner changed that field, and marks the conflict', async () => {
        const {core, db, id} = await suggested('description', 'Better text', {draft: DRAFT({name: 'Shop', description: 'My own rewrite'})});
        await core.decideSuggestion(MOD, {id, decision: 'accept'});
        assert.equal(db.get('Store', STORE)!.description, 'Better text');
        assert.equal(JSON.parse(db.draft(STORE)!.payload).description, 'My own rewrite');
        assert.deepEqual(db.draft(STORE)!.conflictFields, ['description']);
    });

    it('a new website clears "may be down", reads the favicon and starts a screenshot; the draft takes the icon too', async () => {
        const {core, db, id, website} = await suggested('url', 'https://new-shop.example', {
            store: {...LIVE_STORE, websiteDownAt: 'x'}, draft: DRAFT({url: 'https://shop.example', faviconUrl: 'https://shop.example/old.ico'}),
        });
        await core.decideSuggestion(MOD, {id, decision: 'accept'});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.url, store.websiteDownAt, store.faviconUrl], ['https://new-shop.example', undefined, 'https://shop.example/new.ico']);
        assert.deepEqual(website.refreshed, ['https://new-shop.example']);
        assert.deepEqual(website.screenshots, [STORE]);
        const payload = JSON.parse(db.draft(STORE)!.payload);
        assert.deepEqual([payload.url, payload.faviconUrl], ['https://new-shop.example', 'https://shop.example/new.ico']);
    });

    it('keeps the old favicon when none is found, and a failing refresh never blocks the reviewer', async () => {
        const {core, db, id, website} = await suggested('url', 'https://new-shop.example', {store: {...LIVE_STORE, faviconUrl: 'old.ico'}});
        website.favicon = undefined;
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {id});
        assert.equal(db.get('Store', STORE)!.faviconUrl, 'old.ico');
        assert.deepEqual(website.screenshots, [STORE]);
    });

    it('accepting a suggestion that the live value already matches resolves it without writing', async () => {
        const {core, db, id} = await suggested('name', 'New name');
        db.put('Store', {...LIVE_STORE, name: 'New name'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {id});
        assert.equal(db.get('Suggestion', id)!.status, 'accepted');
        assert.equal(db.rows('AuditLog').length, 0);
    });

    it('declining needs a reason, keeps the store as it is and tells the author why', async () => {
        const {core, db, id, notes} = await suggested('name', 'New name');
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline', declineReason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline', declineReason: 'incorrect'}), {id});
        assert.equal(db.get('Store', STORE)!.name, 'Shop');
        assert.deepEqual([db.get('Suggestion', id)!.status, db.get('Suggestion', id)!.declineReason], ['declined', 'incorrect']);
        assert.deepEqual(notes[0].params, {decision: 'declined', field: 'name', reason: 'incorrect'});
    });

    it('the first decision wins; accepting one suggestion leaves the others open (they turn outdated)', async () => {
        const {core, db, id} = await suggested('name', 'First');
        const second = (await core.suggestEdit({sub: 'third', groups: ['User']}, suggest('name', 'Second'))).id!;
        await core.decideSuggestion(MOD, {id, decision: 'accept'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {error: 'ALREADY_DECIDED'});
        assert.equal(db.get('Suggestion', second)!.status, 'open');
        const open = await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE});
        assert.deepEqual(open.map(item => [item.id, item.outdated]), [[second, true]]);
    });
});

describe('feedback: reopenStore and unpublishStore', () => {
    it('reopening clears closedAt, audits it and tells the owner when a moderator did it', async () => {
        const {core, db, notes} = setup({store: {...LIVE_STORE, closedAt: 'x'}});
        assert.deepEqual(await core.operations.reopenStore!(MOD, {storeId: STORE}), {id: STORE});
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.deepEqual(types(notes), ['storeReopened']);
        assert.equal(db.rows('AuditLog').length, 1);
        assert.deepEqual(await core.operations.reopenStore!(MOD, {storeId: STORE}), {error: 'NO_CHANGE'});
    });

    it('only the owner or staff may reopen', async () => {
        const {core} = setup({store: {...LIVE_STORE, closedAt: 'x'}});
        await assert.rejects(core.operations.reopenStore!(STRANGER, {storeId: STORE}), ForbiddenError);
        assert.deepEqual(await core.operations.reopenStore!(OWNER, {storeId: STORE}), {id: STORE});
    });

    it('a moderator unpublishing someone else\'s store must give a valid reason, and the owner is told', async () => {
        const {core, db, notes} = setup();
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE, reason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE, reason: 'not_a_store', note: 'Blog'}), {id: STORE});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.published, store.unpublishedReason, store.unpublishedNote], [false, 'not_a_store', 'Blog']);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['unpublished', OWNER.sub, {reason: 'not_a_store'}]]);
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit!.action, audit!.field, audit!.oldValue, audit!.newValue], ['unpublish', 'published', 'true', 'false']);
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE, reason: 'other'}), {error: 'NO_CHANGE'});
    });

    it('an owner unpublishing their own store gives no reason and wipes an older banner', async () => {
        const {core, db, notes} = setup({store: {...LIVE_STORE, unpublishedReason: 'scam', unpublishedNote: 'old', unpublishedAt: 'x', duplicateOfStoreId: 'y'}});
        assert.deepEqual(await core.operations.unpublishStore!(OWNER, {storeId: STORE}), {id: STORE});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.published, store.unpublishedReason, store.unpublishedNote, store.unpublishedAt, store.duplicateOfStoreId], [false, undefined, undefined, undefined, undefined]);
        assert.equal(db.rows('AuditLog')[0]!.action, 'unpublish');
        assert.equal(notes.length, 0);
    });

    it('a moderator who owns the store needs no reason, a stranger may not unpublish it at all', async () => {
        const {core} = setup({store: {...LIVE_STORE, owner: MOD.sub}});
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE}), {id: STORE});
        const other = setup();
        await assert.rejects(other.core.operations.unpublishStore!(STRANGER, {storeId: STORE}), ForbiddenError);
    });
});

describe('feedback: dismissFeedback, targetFeedback and reviewQueue', () => {
    it('only the author clears their own report or suggestion', async () => {
        const {core, db} = setup();
        const reportId = (await core.reportTarget(STRANGER, report())).id!;
        const suggestionId = (await core.suggestEdit(STRANGER, suggest('name', 'New'))).id!;
        await assert.rejects(core.dismissFeedback(MOD, {id: reportId, kind: 'report'}), ForbiddenError);
        assert.equal(await core.dismissFeedback(STRANGER, {id: reportId, kind: 'report'}), true);
        assert.equal(await core.dismissFeedback(STRANGER, {id: suggestionId, kind: 'suggestion'}), true);
        assert.equal(await core.dismissFeedback(STRANGER, {id: reportId, kind: 'report'}), false);
        assert.equal(db.rows('Report').length + db.rows('Suggestion').length, 0);
        await assert.rejects(core.dismissFeedback(STRANGER, {id: reportId, kind: 'nope'}));
    });

    it('targetFeedback hides all feedback from owners while staff can decide suggestions', async () => {
        const {core} = setup();
        const reportId = (await core.reportTarget(STRANGER, report())).id!;
        const decided = (await core.reportTarget(STRANGER, report({reason: 'other'}))).id!;
        await core.decideReport(MOD, {id: decided, decision: 'dismiss'});
        const suggestionId = (await core.suggestEdit(STRANGER, suggest('tags', ['t1', 't9']))).id!;
        await assert.rejects(core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE}), ForbiddenError);
        const items = await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE});
        const suggestionItem = items.find(item => item.id === suggestionId)!;
        assert.deepEqual(suggestionItem.proposedValue, ['t1', 't9']);
        assert.deepEqual(suggestionItem.baseValue, ['t1']);
        assert.equal(suggestionItem.outdated, false);
        assert.equal((await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE})).length, 2);
        assert.ok((await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE})).some(item => item.id === reportId));
        await assert.rejects(core.decideSuggestion(OWNER, {id: suggestionId, decision: 'accept'}), ForbiddenError);
        assert.deepEqual(await core.decideSuggestion(MOD, {id: suggestionId, decision: 'accept'}), {id: suggestionId});
        await assert.rejects(core.targetFeedback(STRANGER, {targetModule: 'Store', targetId: STORE}), ForbiddenError);
    });

    it('reviewQueue is for staff only and lists everything open, oldest first, with outdated suggestions flagged', async () => {
        const {core, db, setClock} = setup();
        await assert.rejects(core.reviewQueue(OWNER, {targetModule: 'Store'}), ForbiddenError);
        await assert.rejects(core.reviewQueue(undefined, {targetModule: 'Store'}), ForbiddenError);
        const first = (await core.suggestEdit(STRANGER, suggest('name', 'First'))).id!;
        setClock('2026-12-04T10:05:00.000Z');
        const second = (await core.reportTarget(STRANGER, report())).id!;
        db.put('Store', {...LIVE_STORE, name: 'Changed since'});
        const queue = await core.reviewQueue(ADMIN, {targetModule: 'Store'});
        assert.deepEqual(queue.map(item => [item.id, item.kind, item.outdated]), [[first, 'suggestion', true], [second, 'report', undefined]]);
    });
});

describe('feedback: the handler dispatch', () => {
    it('answers every operation of the schema by event.fieldName (Amplify sends no event.info)', async () => {
        const calls: string[] = [];
        const fake = (name: string) => async (identity: unknown, args: Item) => { calls.push(`${name}:${JSON.stringify(args)}`); return true; };
        const generic = ['reportTarget', 'suggestEdit', 'decideReport', 'decideSuggestion', 'dismissFeedback', 'targetFeedback', 'reviewQueue'];
        const feedback: any = {
            ...Object.fromEntries(generic.map(name => [name, fake(name)])),
            operations: {reopenStore: fake('reopenStore'), unpublishStore: fake('unpublishStore'), unpublishTip: fake('unpublishTip')},
        };
        for (const name of OPERATION_NAMES) {
            await dispatch(feedback, {typeName: 'Mutation', fieldName: name, arguments: {n: name}, identity: STRANGER});
        }
        assert.deepEqual(calls, OPERATION_NAMES.map(name => `${name}:${JSON.stringify({n: name})}`));
        await assert.rejects(dispatch(feedback, {typeName: 'Mutation', fieldName: 'nope', arguments: {}}), /Unknown operation nope/);
        // An adapter operation is reached by its own name only: object prototype names are not operations.
        await assert.rejects(dispatch(feedback, {typeName: 'Mutation', fieldName: 'constructor', arguments: {}}), /Unknown operation constructor/);
    });

    it('passes the identity and arguments through to the real core', async () => {
        const {core} = setup();
        const result = await dispatch(core, {typeName: 'Mutation', fieldName: 'reportTarget', arguments: report(), identity: STRANGER});
        assert.deepEqual(result, {id: 'id-1'});
        const reopened = await dispatch(setup({store: {...LIVE_STORE, closedAt: 'x'}}).core, {typeName: 'Mutation', fieldName: 'reopenStore', arguments: {storeId: STORE}, identity: MOD});
        assert.deepEqual(reopened, {id: STORE});
    });
});

// ── more than one module: the core knows no module, an adapter brings its own ────────────────────────────────────

/** A module that takes reports but no suggested edits: what a tips or comments adapter would start as. */
const NOTE_MODULE = 'Note';
const noteAdapter = (log: string[] = [], overrides: Partial<FeedbackTargetAdapter> = {}): AdapterFactory => (): FeedbackTargetAdapter => ({
    module: NOTE_MODULE,
    targetKind: 'note',
    reasons: ['spam', 'other'],
    relatedReasons: [],
    suggestible: {},
    staffOnly: false,
    onePerPerson: false,
    confirmActions: [],
    confirmsWithoutTarget: false,
    loadLive: async id => (id === 'note-1' ? {id, owner: 'note-owner', published: true} : undefined),
    removed: live => !live,
    context: async (id, sub) => {
        const live = id === 'note-1' ? {id, owner: 'note-owner', published: true} : undefined;
        return {live, known: Boolean(live), owned: Boolean(sub) && live?.owner === sub};
    },
    ownerOf: live => live.owner,
    mayFile: () => true,
    relatedExists: async () => false,
    reportChangesNothing: () => false,
    cleanValue: () => undefined,
    readValue: () => null,
    onReportConfirmed: ({report: row}) => { log.push(`confirmed:${row.id}`); return {steps: []}; },
    applySuggestion: () => ({steps: []}),
    ...overrides,
});

describe('feedback: more than one module', () => {
    it('rejects an unknown targetModule as data (reports, suggestions) and as an error (queries)', async () => {
        const {core} = setup();
        assert.deepEqual(await core.reportTarget(STRANGER, report({targetModule: 'Ghost'})), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({targetModule: undefined})), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({targetModule: 'constructor'})), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('name', 'New', {targetModule: 'Ghost'})), {error: 'INVALID_INPUT'});
        await assert.rejects(core.targetFeedback(MOD, {targetModule: 'Ghost', targetId: STORE}), /Unknown targetModule/);
        await assert.rejects(core.reviewQueue(MOD, {targetModule: 'Ghost'}), /Unknown targetModule/);
    });

    it('a module without suggestible fields refuses every suggestion, but takes reports', async () => {
        const {core, db} = setup({extraAdapters: [noteAdapter()]});
        assert.deepEqual(await core.suggestEdit(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', field: 'name', proposedValue: JSON.stringify('x')}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.suggestEdit(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', field: 'constructor', proposedValue: JSON.stringify('x')}), {error: 'INVALID_INPUT'});
        assert.equal(db.rows('Suggestion').length, 0);
        const result = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
        assert.deepEqual(result, {id: 'id-1'});
        assert.equal(db.get('Report', 'id-1')!.targetModule, NOTE_MODULE);
        // A reason of another module is not a reason of this one.
        assert.deepEqual(await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'scam'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'ghost', reason: 'spam'}), {error: 'TARGET_NOT_FOUND'});
    });

    it('notifies with the module of the adapter and the kind of its target', async () => {
        const {core, notes, handled} = setup({extraAdapters: [noteAdapter()]});
        const {id} = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'other'});
        assert.deepEqual(notes.map(note => [note.module, note.type, note.target, note.to]), [
            [NOTE_MODULE, 'reportFiled', {kind: 'report', id}, undefined],
            [NOTE_MODULE, 'reportReceived', {kind: 'note', id: 'note-1'}, 'note-owner'],
        ]);
        notes.length = 0;
        await core.decideReport(MOD, {id, decision: 'dismiss'});
        assert.deepEqual(notes.map(note => [note.module, note.type, note.target, note.to]), [[NOTE_MODULE, 'reportDecided', {kind: 'note', id: 'note-1'}, STRANGER.sub]]);
        assert.deepEqual(handled, [{module: NOTE_MODULE, target: {kind: 'report', id}, by: {id: MOD.sub, name: 'modmod'}}]);
    });

    it('runs the adapter of the report\'s own module when it is confirmed', async () => {
        const log: string[] = [];
        const {core, db} = setup({extraAdapters: [noteAdapter(log)]});
        const note = (await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'})).id!;
        const store = (await core.reportTarget(STRANGER, report({reason: 'closed'}))).id!;
        await core.decideReport(MOD, {id: note, decision: 'confirm'});
        assert.deepEqual(log, [`confirmed:${note}`]);
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        await core.decideReport(MOD, {id: store, decision: 'confirm'});
        assert.deepEqual(log, [`confirmed:${note}`]);
        assert.ok(db.get('Store', STORE)!.closedAt);
    });

    it('reviewQueue(targetModule) and targetFeedback only return that module\'s items', async () => {
        const {core, db} = setup({extraAdapters: [noteAdapter()]});
        const storeReport = (await core.reportTarget(STRANGER, report())).id!;
        const storeEdit = (await core.suggestEdit(STRANGER, suggest('name', 'New name'))).id!;
        const noteReport = (await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'})).id!;
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Store'})).map(item => item.id).sort(), [storeReport, storeEdit].sort());
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: NOTE_MODULE})).map(item => [item.id, item.targetModule, item.targetId]), [[noteReport, NOTE_MODULE, 'note-1']]);
        // The same id in two modules stays apart: an index query returns both rows, the module filter splits them.
        db.put('Report', {id: 'clash', targetModule: NOTE_MODULE, targetId: STORE, reason: 'spam', status: 'open', owner: STRANGER.sub, createdAt: '2026-12-04T10:00:00.000Z'});
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE})).map(item => item.id).sort(), [storeReport, storeEdit].sort());
        assert.ok(!(await core.reviewQueue(MOD, {targetModule: 'Store'})).some(item => item.id === 'clash'));
        // Items carry the module and the target (the frontend needs both).
        const [first] = await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE});
        assert.deepEqual([first!.targetModule, first!.targetId], ['Store', STORE]);
    });

    it('refuses two adapters for one module and two operations of one name', () => {
        const dynamo = createFakeDynamo().client as any;
        const store = createStoreTarget({tables: {store: 'Store', draft: 'Draft', location: 'Location'}});
        assert.throws(() => createFeedback({dynamo, tables: T, adapters: [store, store]}), /Two feedback adapters for Store/);
        const withOps = (module: string): AdapterFactory => env => ({...noteAdapter()(env), module, operations: {shared: async () => ({})}});
        assert.throws(() => createFeedback({dynamo, tables: T, adapters: [withOps('A'), withOps('B')]}), /Two feedback operations named shared/);
    });
});

// ── what the generic engine offers a module that is NOT like the store (tips and comments are built on this) ────────

/** Rows of the fake module: a live one, one the author removed (a row that says so), and one that is gone altogether. */
const NOTES: Record<string, Item> = {
    'note-1': {id: 'note-1', owner: 'note-owner', text: 'Live text'},
    'note-removed': {id: 'note-removed', owner: 'note-owner', text: '', deleted: true},
};
const ORIGINALS: Record<string, string> = {'note-removed': 'What the author wrote before deleting it'};

/** Only staff decide, one open report per person, its own confirm actions, a removed target stays decidable, staff read the original. */
const strictNote = (log: string[] = []): AdapterFactory => noteAdapter(log, {
    staffOnly: true,
    onePerPerson: true,
    confirmActions: ['delete', 'edit'],
    confirmsWithoutTarget: true,
    loadLive: async id => NOTES[id],
    removed: live => !live || live.deleted === true,
    context: async (id, sub) => {
        const live = NOTES[id];
        return {live, known: Boolean(live), owned: Boolean(sub) && live?.owner === sub};
    },
    // The author reports nothing of their own.
    mayFile: (_live, {owned}) => !owned,
    inspectTarget: async (id, live) => ({text: live && !live.deleted ? live.text : ORIGINALS[id]}),
    onReportConfirmed: ({report: row, action, text}) => { log.push(`confirmed:${row.id}:${action ?? 'none'}:${text ?? ''}`); return {steps: []}; },
});

describe('feedback: a module where only staff decide', () => {
    const NOTE_OWNER = {sub: 'note-owner', groups: ['User']};
    const filedOn = async (targetId: string, log: string[] = []) => {
        const harness = setup({extraAdapters: [strictNote(log)]});
        const {id} = await harness.core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId, reason: 'spam'});
        harness.notes.length = 0;
        return {...harness, id: id!};
    };

    it('does not tell the owner about a report, but alerts staff', async () => {
        const {core, notes} = setup({extraAdapters: [strictNote()]});
        const {id} = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
        assert.deepEqual(notes.map(note => [note.type, note.to]), [['reportFiled', undefined]]);
        assert.ok(id);
    });

    it('only Moderator and Admin decide a report and read targetFeedback: the owner is refused', async () => {
        const {core, id} = await filedOn('note-1');
        await assert.rejects(core.decideReport(NOTE_OWNER, {id, decision: 'dismiss'}), ForbiddenError);
        await assert.rejects(core.targetFeedback(NOTE_OWNER, {targetModule: NOTE_MODULE, targetId: 'note-1'}), ForbiddenError);
        assert.equal((await core.targetFeedback(MOD, {targetModule: NOTE_MODULE, targetId: 'note-1'})).length, 1);
        assert.deepEqual(await core.decideReport(ADMIN, {id, decision: 'dismiss'}), {id});
    });

    it('a staff member can decide feedback on their own store', async () => {
        const {core} = setup({store: {...LIVE_STORE, owner: MOD.sub}});
        const {id} = await core.reportTarget(STRANGER, report());
        assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'dismiss'}), {id});
    });

    it('does not let the author report their own content', async () => {
        const {core} = setup({extraAdapters: [strictNote()]});
        assert.deepEqual(await core.reportTarget(NOTE_OWNER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'}), {error: 'TARGET_NOT_FOUND'});
    });
});

describe('feedback: one open report per person', () => {
    it('refuses a second open report on the same target and does not count it against the hourly budget', async () => {
        const {core, db} = setup({extraAdapters: [strictNote()]});
        const args = {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'};
        assert.deepEqual(await core.reportTarget(STRANGER, args), {id: 'id-1'});
        for (let i = 0; i < MAX_SENDS_PER_HOUR; i++) assert.deepEqual(await core.reportTarget(STRANGER, {...args, reason: 'other'}), {error: 'ALREADY_REPORTED'});
        assert.equal(db.rows('Report').length, 1);
        // Another person, and another target, are fine; the repeat did not use up the budget.
        assert.deepEqual(await core.reportTarget({sub: 'second', groups: ['User']}, args), {id: 'id-2'});
        assert.deepEqual(await core.reportTarget(STRANGER, {...args, targetId: 'note-removed'}), {id: 'id-3'});
    });

    it('allows a new report once the first one is decided', async () => {
        const {core} = setup({extraAdapters: [strictNote()]});
        const args = {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'};
        const {id} = await core.reportTarget(STRANGER, args);
        await core.decideReport(MOD, {id: id!, decision: 'dismiss'});
        assert.equal((await core.reportTarget(STRANGER, args)).error, undefined);
    });

    it('does not apply to the store: several reports on one store are normal', async () => {
        const {core} = setup();
        assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'closed'})), {id: 'id-1'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'website_dead'})), {id: 'id-2'});
    });
});

describe('feedback: confirm actions', () => {
    it('hands the action and the text to the adapter; none is "confirmed, nothing to do"', async () => {
        const log: string[] = [];
        const {core, id} = await (async () => {
            const harness = setup({extraAdapters: [strictNote(log)]});
            const {id: first} = await harness.core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
            return {...harness, id: first!};
        })();
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'edit', text: '  Reworded  '}), {id});
        assert.deepEqual(log, [`confirmed:${id}:edit:Reworded`]);
    });

    it('confirms with no action', async () => {
        const log: string[] = [];
        const {core} = setup({extraAdapters: [strictNote(log)]});
        const {id} = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
        assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'confirm', action: '   '}), {id});
        assert.deepEqual(log, [`confirmed:${id}:none:`]);
    });

    it('refuses an action the adapter does not know, and a text that is not text or too long', async () => {
        const {core} = setup({extraAdapters: [strictNote()]});
        const {id} = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
        for (const args of [{action: 'ban'}, {action: 'edit', text: 5}, {action: 'edit', text: 'x'.repeat(2001)}, {action: 7}]) {
            assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'confirm', ...args}), {error: 'INVALID_INPUT'});
        }
        assert.equal((await core.reviewQueue(MOD, {targetModule: NOTE_MODULE})).length, 1);
    });

    it('a module with no actions refuses any action (the store takes only its unpublish reasons)', async () => {
        const {core} = setup();
        const {id} = await core.reportTarget(STRANGER, report({reason: 'scam'}));
        assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'confirm', action: 'delete'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'confirm', action: 'other'}), {id});
    });

    it('ignores an action when the report is dismissed', async () => {
        const log: string[] = [];
        const {core} = setup({extraAdapters: [strictNote(log)]});
        const {id} = await core.reportTarget(STRANGER, {targetModule: NOTE_MODULE, targetId: 'note-1', reason: 'spam'});
        assert.deepEqual(await core.decideReport(MOD, {id: id!, decision: 'dismiss', action: 'delete'}), {id});
        assert.deepEqual(log, []);
    });
});

describe('feedback: a report on a removed target', () => {
    const fileOn = async (targetId: string, log: string[] = []) => {
        const harness = setup({extraAdapters: [strictNote(log)]});
        harness.db.put('Report', {id: 'r-gone', targetModule: NOTE_MODULE, targetId, reason: 'spam', status: 'open', owner: STRANGER.sub, createdAt: '2026-12-04T10:00:00.000Z'});
        return harness;
    };

    it('stays in the queue, marked removed, with the text staff should read', async () => {
        const {core} = await fileOn('note-removed');
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: NOTE_MODULE})).map(item => [item.id, item.removed, item.targetText]),
            [['r-gone', true, ORIGINALS['note-removed']]]);
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: NOTE_MODULE, targetId: 'note-removed'})).map(item => [item.removed, item.targetText]),
            [[true, ORIGINALS['note-removed']]]);
    });

    it('marks a hard-deleted target removed without text, and a live one not removed with its text', async () => {
        const gone = await fileOn('note-vanished');
        assert.deepEqual((await gone.core.reviewQueue(MOD, {targetModule: NOTE_MODULE})).map(item => [item.removed, item.targetText]), [[true, undefined]]);
        const live = await fileOn('note-1');
        assert.deepEqual((await live.core.reviewQueue(MOD, {targetModule: NOTE_MODULE})).map(item => [item.removed, item.targetText]), [[false, 'Live text']]);
    });

    it('can be confirmed without an action, or dismissed, and tells the reporter', async () => {
        const log: string[] = [];
        const {core, notes} = await fileOn('note-removed', log);
        assert.deepEqual(await core.decideReport(MOD, {id: 'r-gone', decision: 'confirm'}), {id: 'r-gone'});
        assert.deepEqual(log, [], 'the adapter has nothing to act on');
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['reportDecided', STRANGER.sub, {outcome: 'confirmed'}]]);
        const other = await fileOn('note-vanished');
        assert.deepEqual(await other.core.decideReport(MOD, {id: 'r-gone', decision: 'dismiss'}), {id: 'r-gone'});
    });

    it('cannot be confirmed WITH an action: there is nothing to act on', async () => {
        const {core} = await fileOn('note-removed');
        assert.deepEqual(await core.decideReport(MOD, {id: 'r-gone', decision: 'confirm', action: 'delete'}), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await core.decideReport(MOD, {id: 'r-gone', decision: 'confirm', text: 'x'}), {error: 'TARGET_NOT_FOUND'});
    });

    it('the store confirms without its row (only recording it), and never adds removed or text to its items', async () => {
        const {core, db} = setup({store: null})
        db.put('Report', {id: 'r-store', targetModule: 'Store', targetId: STORE, reason: 'closed', status: 'open', owner: STRANGER.sub, createdAt: '2026-12-04T10:00:00.000Z'});
        const [item] = await core.reviewQueue(MOD, {targetModule: 'Store'});
        assert.ok(!('removed' in item!) && !('targetText' in item!));
        assert.deepEqual(await core.decideReport(MOD, {id: 'r-store', decision: 'confirm'}), {id: 'r-store'});
    });
});

// ── tips: reports only, staff decide, one open report per person ──────────────────────────────────────────────────

describe('feedback: reports on tips', () => {
    const TIP = 'tip-1';
    const LIVE_TIP = {id: TIP, title: 'Foam armour', owner: OWNER.sub, published: true};
    const tipReport = (extra: Item = {}) => ({targetModule: 'Tip', targetId: TIP, reason: 'spam', ...extra});

    function tipSetup(tip: Item | null = LIVE_TIP) {
        const harness = setup({extraAdapters: [createTipTarget({tables: {tip: 'Tip'}})]});
        if (tip) harness.db.put('Tip', tip);
        return harness;
    }

    it('takes the five reasons and nothing else, and no suggested edits', async () => {
        const {core, db} = tipSetup();
        assert.deepEqual(await core.reportTarget(STRANGER, tipReport({reason: 'nope'})), {error: 'INVALID_INPUT'});
        for (const [index, reason] of ['spam', 'wrong', 'dangerous', 'copyright', 'other'].entries()) {
            const reporter = {sub: `reporter-${index}`, groups: ['User']};
            assert.ok((await core.reportTarget(reporter, tipReport({reason}))).id, reason);
        }
        assert.equal(db.rows('Report').length, 5);
        assert.deepEqual(await core.suggestEdit(STRANGER, {targetModule: 'Tip', targetId: TIP, field: 'title', proposedValue: JSON.stringify('x')}), {error: 'INVALID_INPUT'});
    });

    it('alerts staff only: the author is not told that a report was filed', async () => {
        const {core, notes} = tipSetup();
        await core.reportTarget(STRANGER, tipReport());
        assert.deepEqual(types(notes), ['reportFiled']);
        assert.equal(notes[0].module, 'Tip');
    });

    it('refuses the author, an unpublished tip and a deleted tip', async () => {
        assert.deepEqual(await tipSetup().core.reportTarget(OWNER, tipReport()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await tipSetup({...LIVE_TIP, published: false}).core.reportTarget(STRANGER, tipReport()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await tipSetup({...LIVE_TIP, deletedAt: '2026-12-01T00:00:00.000Z'}).core.reportTarget(STRANGER, tipReport()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await tipSetup(null).core.reportTarget(STRANGER, tipReport()), {error: 'TARGET_NOT_FOUND'});
    });

    it('lets a person report a tip once at a time, others still can, and a decided report frees them', async () => {
        const {core} = tipSetup();
        const first = await core.reportTarget(STRANGER, tipReport());
        assert.ok(first.id);
        assert.deepEqual(await core.reportTarget(STRANGER, tipReport({reason: 'wrong'})), {error: 'ALREADY_REPORTED'});
        assert.ok((await core.reportTarget({sub: 'other-sub', groups: ['User']}, tipReport())).id);
        assert.deepEqual(await core.decideReport(MOD, {id: first.id, decision: 'dismiss'}), {id: first.id});
        assert.ok((await core.reportTarget(STRANGER, tipReport())).id);
    });

    it('is decided by staff only: neither the author nor another person decides or reads the open reports', async () => {
        const {core} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport());
        await assert.rejects(core.decideReport(OWNER, {id, decision: 'dismiss'}), ForbiddenError);
        await assert.rejects(core.decideReport(STRANGER, {id, decision: 'dismiss'}), ForbiddenError);
        await assert.rejects(core.targetFeedback(OWNER, {targetModule: 'Tip', targetId: TIP}), ForbiddenError);
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: 'Tip', targetId: TIP})).map(item => item.id), [id]);
    });

    it('confirms with no action: the decision is recorded, the tip is untouched, the reporter is told', async () => {
        const {core, db, notes} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport());
        notes.length = 0;
        assert.deepEqual(await core.decideReport(ADMIN, {id, decision: 'confirm', note: 'Talked to the author'}), {id});
        assert.equal(db.get('Report', id)!.status, 'confirmed');
        assert.equal(db.get('Report', id)!.decisionNote, 'Talked to the author');
        assert.equal(db.get('Tip', TIP)!.published, true);
        assert.equal(db.rows('AuditLog').length, 0);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['reportDecided', STRANGER.sub, {outcome: 'confirmed'}]]);
    });

    it('confirms with a reason: the tip goes offline, with an audit row, and the author is told why', async () => {
        const {core, db, notes} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport({reason: 'wrong'}));
        notes.length = 0;
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'dangerous'}), {id});
        const tip = db.get('Tip', TIP)!;
        assert.equal(tip.published, false);
        assert.equal(tip.unpublishedReason, 'dangerous');
        assert.ok(tip.unpublishedAt);
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit!.entityType, audit!.entityId, audit!.field, audit!.newValue, audit!.reason, audit!.targetUserId], ['Tip', TIP, 'published', 'false', 'dangerous', OWNER.sub]);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]).sort(), [
            ['reportDecided', STRANGER.sub, {outcome: 'confirmed'}],
            ['unpublished', OWNER.sub, {reason: 'dangerous'}],
        ]);
    });

    it('confirming with a reason and a note stores the note as the banner note', async () => {
        const {core, db} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport());
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'spam', note: 'Ad'}), {id});
        assert.deepEqual([db.get('Tip', TIP)!.unpublishedReason, db.get('Tip', TIP)!.unpublishedNote], ['spam', 'Ad']);
    });

    it('a moderator unpublishing someone else\'s tip must give a valid reason, and the author is told', async () => {
        const {core, db, notes} = tipSetup();
        const unpublishTip = core.operations.unpublishTip!;
        assert.deepEqual(await unpublishTip(MOD, {tipId: TIP}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await unpublishTip(MOD, {tipId: TIP, reason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await unpublishTip(MOD, {tipId: TIP, reason: 'spam', note: 'x'.repeat(5000)}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await unpublishTip(MOD, {tipId: TIP, reason: 'dangerous', note: 'Fix the glue'}), {id: TIP});
        const tip = db.get('Tip', TIP)!;
        assert.deepEqual([tip.published, tip.unpublishedReason, tip.unpublishedNote, tip.lastModifiedBy], [false, 'dangerous', 'Fix the glue', MOD.sub]);
        assert.ok(tip.unpublishedAt);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['unpublished', OWNER.sub, {reason: 'dangerous'}]]);
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit!.entityType, audit!.field, audit!.oldValue, audit!.newValue, audit!.reason, audit!.targetUserId], ['Tip', 'published', 'true', 'false', 'dangerous', OWNER.sub]);
        assert.deepEqual(await unpublishTip(MOD, {tipId: TIP, reason: 'spam'}), {error: 'NO_CHANGE'});
    });

    it('an owner unpublishing their own tip gives no reason and wipes an older banner', async () => {
        const {core, db, notes} = tipSetup({...LIVE_TIP, unpublishedReason: 'spam', unpublishedNote: 'old', unpublishedAt: 'x'});
        assert.deepEqual(await core.operations.unpublishTip!(OWNER, {tipId: TIP, reason: 'spam', note: 'ignored'}), {id: TIP});
        const tip = db.get('Tip', TIP)!;
        assert.deepEqual([tip.published, tip.unpublishedReason, tip.unpublishedNote, tip.unpublishedAt], [false, undefined, undefined, undefined]);
        assert.equal(notes.length, 0);
    });

    it('a stranger may not unpublish, an unknown or deleted tip is not found', async () => {
        await assert.rejects(tipSetup().core.operations.unpublishTip!(STRANGER, {tipId: TIP}), ForbiddenError);
        assert.deepEqual(await tipSetup(null).core.operations.unpublishTip!(MOD, {tipId: TIP, reason: 'spam'}), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await tipSetup({...LIVE_TIP, deletedAt: 'x'}).core.operations.unpublishTip!(MOD, {tipId: TIP, reason: 'spam'}), {error: 'TARGET_NOT_FOUND'});
    });

    it('refuses a reason that is not one of the tip reasons', async () => {
        const {core, db} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport());
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete'}), {error: 'INVALID_INPUT'});
        assert.equal(db.get('Tip', TIP)!.published, true);
    });

    it('still decides a report once the tip is gone: confirmed with no action, never with a reason', async () => {
        const {core, db} = tipSetup();
        const {id} = await core.reportTarget(STRANGER, tipReport());
        db.put('Tip', {...LIVE_TIP, published: false});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'spam'}), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {id});
        const second = await tipSetup().core.reportTarget(STRANGER, tipReport());
        assert.ok(second.id);
    });

    it('marks reports on a removed tip as removed in the queue, and not on a live one', async () => {
        const {core, db} = tipSetup();
        await core.reportTarget(STRANGER, tipReport());
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Tip'})).map(item => [item.removed, item.targetText]), [[false, undefined]]);
        db.put('Tip', {...LIVE_TIP, deletedAt: '2026-12-02T00:00:00.000Z'});
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Tip'})).map(item => [item.removed, item.targetText]), [[true, undefined]]);
        db.put('Tip', {...LIVE_TIP, published: false});
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Tip'})).map(item => item.removed), [true]);
    });
});

// ── comments: reports only, staff decide, one open report per person, confirming removes or replaces the text ────────────

describe('feedback: reports on comments', () => {
    const COMMENT = 'comment-1';
    const AUTHOR = {sub: 'author-sub', groups: ['User']};
    const LIVE_COMMENT = {id: COMMENT, content: 'Buy cheap foam at example.com', owner: AUTHOR.sub, commentType: 'general', tipId: 'tip-9', createdAt: '2026-12-01T00:00:00.000Z'};
    const commentReport = (extra: Item = {}) => ({targetModule: 'Comment', targetId: COMMENT, reason: 'spam', ...extra});

    function commentSetup(comment: Item | null = LIVE_COMMENT) {
        const harness = setup({extraAdapters: [createCommentTarget({tables: {comment: 'Comment', audit: 'AuditLog'}})]});
        if (comment) harness.db.put('Comment', comment);
        return harness;
    }

    /** The comment as its author's own delete leaves it, with the audit row that delete wrote. */
    function authorDeleted(db: ReturnType<typeof createFakeDynamo>, content = LIVE_COMMENT.content) {
        db.put('Comment', {id: COMMENT, content: '', deleted: true, tipId: 'tip-9'});
        db.put('AuditLog', {id: 'audit-old', entityType: 'Comment', entityId: COMMENT, action: 'soft_delete', oldValue: content, createdAt: '2026-12-02T00:00:00.000Z'});
    }

    it('takes the five reasons and nothing else, and no suggested edits', async () => {
        const {core, db} = commentSetup();
        assert.deepEqual(await core.reportTarget(STRANGER, commentReport({reason: 'wrong'})), {error: 'INVALID_INPUT'});
        for (const [index, reason] of ['spam', 'harassment', 'inappropriate', 'personal_info', 'other'].entries()) {
            const reporter = {sub: `reporter-${index}`, groups: ['User']};
            assert.ok((await core.reportTarget(reporter, commentReport({reason}))).id, reason);
        }
        assert.equal(db.rows('Report').length, 5);
        assert.deepEqual(await core.suggestEdit(STRANGER, {targetModule: 'Comment', targetId: COMMENT, field: 'content', proposedValue: JSON.stringify('x')}), {error: 'INVALID_INPUT'});
    });

    it('alerts staff only: the author is never told that a report was filed', async () => {
        const {core, notes} = commentSetup();
        await core.reportTarget(STRANGER, commentReport());
        assert.deepEqual(types(notes), ['reportFiled']);
        assert.equal(notes[0].module, 'Comment');
    });

    it('refuses the author, a deleted comment and a missing one', async () => {
        assert.deepEqual(await commentSetup().core.reportTarget(AUTHOR, commentReport()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await commentSetup({...LIVE_COMMENT, deleted: true, content: '', owner: undefined}).core.reportTarget(STRANGER, commentReport()), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await commentSetup(null).core.reportTarget(STRANGER, commentReport()), {error: 'TARGET_NOT_FOUND'});
    });

    it('lets a person report a comment once at a time, others still can, and a decided report frees them', async () => {
        const {core} = commentSetup();
        const first = await core.reportTarget(STRANGER, commentReport());
        assert.ok(first.id);
        assert.deepEqual(await core.reportTarget(STRANGER, commentReport({reason: 'other'})), {error: 'ALREADY_REPORTED'});
        assert.ok((await core.reportTarget({sub: 'other-sub', groups: ['User']}, commentReport())).id);
        assert.deepEqual(await core.decideReport(MOD, {id: first.id, decision: 'dismiss'}), {id: first.id});
        assert.ok((await core.reportTarget(STRANGER, commentReport())).id);
    });

    it('is decided by staff only: neither the author nor the reporter decides or reads the open reports', async () => {
        const {core} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        await assert.rejects(core.decideReport(AUTHOR, {id, decision: 'dismiss'}), ForbiddenError);
        await assert.rejects(core.decideReport(STRANGER, {id, decision: 'dismiss'}), ForbiddenError);
        await assert.rejects(core.targetFeedback(AUTHOR, {targetModule: 'Comment', targetId: COMMENT}), ForbiddenError);
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: 'Comment', targetId: COMMENT})).map(item => item.id), [id]);
    });

    it('dismisses: nothing changes and the reporter is told', async () => {
        const {core, db, notes} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        notes.length = 0;
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'dismiss'}), {id});
        assert.deepEqual(db.get('Comment', COMMENT), LIVE_COMMENT);
        assert.equal(db.rows('AuditLog').length, 0);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['reportDecided', STRANGER.sub, {outcome: 'dismissed'}]]);
    });

    it('confirms with no action: the decision is recorded, the comment is untouched, the author is told nothing', async () => {
        const {core, db, notes} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        notes.length = 0;
        assert.deepEqual(await core.decideReport(ADMIN, {id, decision: 'confirm', note: 'Talked to the author'}), {id});
        assert.equal(db.get('Report', id)!.status, 'confirmed');
        assert.deepEqual(db.get('Comment', COMMENT), LIVE_COMMENT);
        assert.equal(db.rows('AuditLog').length, 0);
        assert.deepEqual(notes.map(note => [note.type, note.to]), [['reportDecided', STRANGER.sub]]);
    });

    it('confirms with delete: the same soft delete as the moderator button, audited with the original, the author told what was done', async () => {
        const {core, db, notes} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        notes.length = 0;
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete'}), {id});
        const comment = db.get('Comment', COMMENT)!;
        assert.deepEqual([comment.content, comment.deleted, comment.owner, comment.commentType], ['', true, undefined, undefined]);
        const [audit] = db.rows('AuditLog');
        assert.deepEqual(
            [audit!.entityType, audit!.entityId, audit!.action, audit!.oldValue, audit!.targetUserId, audit!.actorId, audit!.reason, audit!.entityPath],
            ['Comment', COMMENT, 'soft_delete', LIVE_COMMENT.content, AUTHOR.sub, MOD.sub, 'spam', `/tips/tip-9#comment-${COMMENT}`],
        );
        assert.deepEqual(notes.map(note => [note.type, note.to, note.target, note.params]).sort(), [
            ['removedByModerator', AUTHOR.sub, {kind: 'tips', id: 'tip-9'}, {commentId: COMMENT}],
            ['reportDecided', STRANGER.sub, {kind: 'comment', id: COMMENT}, {outcome: 'confirmed'}],
        ]);
        // Nothing the author is told carries what the comment said or that it was reported.
        assert.ok(!JSON.stringify(notes.find(note => note.type === 'removedByModerator')).includes('foam'));
    });

    it('uses the moderator\'s note as the reason of the audit row when there is one', async () => {
        const {core, db} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete', note: 'Advertising, third time'});
        assert.equal(db.rows('AuditLog')[0]!.reason, 'Advertising, third time');
    });

    it('confirms with edit: the text is replaced, marked as a moderator edit, the original is audited, the author told', async () => {
        const {core, db, notes} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport({reason: 'personal_info'}));
        notes.length = 0;
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'edit', text: 'Buy foam at a shop near you'}), {id});
        const comment = db.get('Comment', COMMENT)!;
        assert.equal(comment.content, 'Buy foam at a shop near you');
        assert.ok(comment.editedByModeratorAt);
        assert.equal(comment.owner, AUTHOR.sub);
        assert.notEqual(comment.deleted, true);
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit!.action, audit!.field, audit!.oldValue, audit!.newValue, audit!.actorId, audit!.targetUserId, audit!.reason],
            ['moderator_edit', 'content', LIVE_COMMENT.content, 'Buy foam at a shop near you', MOD.sub, AUTHOR.sub, 'personal_info']);
        assert.deepEqual(types(notes).sort(), ['editedByModerator', 'reportDecided']);
        assert.deepEqual(notes.find(note => note.type === 'editedByModerator')!.params, {commentId: COMMENT});
    });

    it('refuses an edit without a text (or with a blank one), and any action that is not delete or edit; nothing is written', async () => {
        const {core, db} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'edit'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'edit', text: '   '}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'spam'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(db.get('Comment', COMMENT), LIVE_COMMENT);
        assert.equal(db.get('Report', id)!.status, 'open');
        assert.equal(db.rows('AuditLog').length, 0);
    });

    it('writes the audit row and the comment in ONE transaction: a comment that changed hands meanwhile writes neither', async () => {
        const {core, db} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        // The core read the comment, then somebody else deleted it before the transaction: the guard on the row cancels both writes.
        const raced = {...LIVE_COMMENT, deleted: true};
        const original = db.client.send;
        let first = true;
        db.client.send = async (command: any) => {
            if (first && command.constructor.name === 'TransactWriteCommand') { first = false; db.put('Comment', raced); }
            return original(command);
        };
        // The cancelled transaction is the core's "somebody else got there first".
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete'}), {error: 'ALREADY_DECIDED'});
        assert.equal(db.rows('AuditLog').length, 0);
        assert.equal(db.get('Report', id)!.status, 'open');
    });

    it('keeps a report on a comment its author deleted first: removed, with the original for staff, decidable without an action', async () => {
        const {core, db, notes} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        authorDeleted(db);
        const [item] = await core.reviewQueue(MOD, {targetModule: 'Comment'});
        assert.deepEqual([item!.id, item!.removed, item!.targetText], [id, true, LIVE_COMMENT.content]);
        assert.deepEqual((await core.targetFeedback(MOD, {targetModule: 'Comment', targetId: COMMENT}))[0]!.targetText, LIVE_COMMENT.content);
        notes.length = 0;
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {id});
        assert.deepEqual(types(notes), ['reportDecided']);
    });

    it('refuses an action on a removed comment: nothing is edited or deleted twice', async () => {
        const {core, db} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        authorDeleted(db);
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete'}), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'edit', text: 'new'}), {error: 'TARGET_NOT_FOUND'});
        assert.equal(db.get('Comment', COMMENT)!.content, '');
        assert.equal(db.rows('AuditLog').length, 1);
        assert.equal(db.get('Report', id)!.status, 'open');
    });

    it('shows the live text of a comment that is still there, and the newest original of a removed one', async () => {
        const {core, db} = commentSetup();
        await core.reportTarget(STRANGER, commentReport());
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Comment'})).map(item => [item.removed, item.targetText]), [[false, LIVE_COMMENT.content]]);
        authorDeleted(db);
        db.put('AuditLog', {id: 'audit-older', entityType: 'Comment', entityId: COMMENT, action: 'soft_delete', oldValue: 'an older text', createdAt: '2026-11-01T00:00:00.000Z'});
        db.put('AuditLog', {id: 'audit-other', entityType: 'Comment', entityId: 'comment-2', action: 'soft_delete', oldValue: 'someone else', createdAt: '2026-12-03T00:00:00.000Z'});
        assert.deepEqual((await core.reviewQueue(MOD, {targetModule: 'Comment'})).map(item => item.targetText), [LIVE_COMMENT.content]);
    });

    it('treats a comment that is gone entirely as removed, and still lets staff close the report', async () => {
        const {core, db} = commentSetup();
        const {id} = await core.reportTarget(STRANGER, commentReport());
        db.remove('Comment', COMMENT);
        const [item] = await core.reviewQueue(MOD, {targetModule: 'Comment'});
        assert.equal(item!.removed, true);
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'dismiss'}), {id});
    });
});

// ── a branch of a store: a report that points at ONE branch, and a suggested branch ───────────────────────────────

const BRANCH = {id: 'loc-1', storeId: STORE, postcode: '1012JS', houseNumber: 1, street: 'Dam', city: 'Amsterdam', lat: 52.37, lng: 4.89};
const BRANCH_2 = {id: 'loc-2', storeId: STORE, postcode: '3511LX', houseNumber: 9, houseLetter: 'A', street: 'Markt', city: 'Utrecht', lat: 52.09, lng: 5.12};
const FOREIGN_BRANCH = {id: 'loc-x', storeId: OTHER_STORE, postcode: '1012JS', houseNumber: 7, street: 'Dam', city: 'Amsterdam', lat: 1, lng: 1};

function branchSetup(opts: Parameters<typeof setup>[0] = {}, branches: Item[] = [BRANCH, BRANCH_2]) {
    const ctx = setup(opts);
    for (const branch of [...branches, FOREIGN_BRANCH]) ctx.db.put('Location', {...branch});
    return ctx;
}

const branchReport = (reason = 'branch_closed', subTargetId = 'loc-1', extra: Item = {}) => report({reason, subTargetId, ...extra});

describe('feedback: a report on a branch', () => {
    it('needs a branch of THIS store that was not deleted, else INVALID_INPUT (a wrong one is never stored)', async () => {
        const {core, db} = branchSetup();
        db.put('Location', {...BRANCH_2, deletedAt: '2026-12-01T00:00:00.000Z'});
        assert.deepEqual(await core.reportTarget(STRANGER, report({reason: 'branch_closed'})), {error: 'INVALID_INPUT'}, 'none');
        for (const subTargetId of ['', 'nope', 'loc-x', 'loc-2']) {
            assert.deepEqual(await core.reportTarget(STRANGER, branchReport('branch_closed', subTargetId)), {error: 'INVALID_INPUT'}, subTargetId);
        }
        assert.equal(db.rows('Report').length, 0);
    });

    it('stores the branch with the report, tells staff, and keeps a stray subTargetId off other reasons', async () => {
        const {core, db, notes} = branchSetup();
        const {id} = await core.reportTarget(STRANGER, branchReport('branch_wrong_address', 'loc-1', {note: 'Moved'}));
        assert.deepEqual(db.get('Report', id!), {
            id, targetModule: 'Store', targetId: STORE, reason: 'branch_wrong_address', subTargetId: 'loc-1', note: 'Moved', status: 'open',
            owner: STRANGER.sub, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-04T10:00:00.000Z', __typename: 'Report',
        });
        assert.deepEqual(types(notes), ['reportFiled']);

        const plain = await core.reportTarget(STRANGER, report({reason: 'scam', subTargetId: 'loc-1'}));
        assert.equal(db.get('Report', plain.id!)!.subTargetId, undefined);
    });

    it('allows one open report per person per branch, whatever the reason; another branch or another person is fine', async () => {
        const {core} = branchSetup();
        assert.ok((await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-1'))).id);
        assert.deepEqual(await core.reportTarget(STRANGER, branchReport('branch_wrong_address', 'loc-1')), {error: 'ALREADY_REPORTED'});
        assert.ok((await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-2'))).id);
        assert.ok((await core.reportTarget(MOD, branchReport('branch_closed', 'loc-1'))).id);
        // A store-level report is not blocked by it: several reports on one store stay normal.
        assert.ok((await core.reportTarget(STRANGER, report({reason: 'scam'}))).id);
        assert.ok((await core.reportTarget(STRANGER, report({reason: 'scam'}))).id);
    });

    it('is NO_CHANGE to say a branch that is already closed is closed', async () => {
        const {core} = branchSetup({}, [{...BRANCH, closedAt: '2026-12-02T00:00:00.000Z'}]);
        assert.deepEqual(await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-1')), {error: 'NO_CHANGE'});
        assert.ok((await core.reportTarget(STRANGER, branchReport('branch_wrong_address', 'loc-1'))).id, 'a closed branch can still have a wrong address');
    });

    it('is shown only to moderators with the branch it is about', async () => {
        const {core} = branchSetup();
        await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-2'));
        await assert.rejects(core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE}), ForbiddenError);
        const [item] = await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE});
        assert.deepEqual([item!.reason, item!.subTargetId, item!.removed], ['branch_closed', 'loc-2', undefined]);
        const [queued] = await core.reviewQueue(MOD, {targetModule: 'Store'});
        assert.equal(queued!.subTargetId, 'loc-2');
    });
});

describe('feedback: deciding a report on a branch', () => {
    async function filed(reason = 'branch_closed', subTargetId = 'loc-1', opts: Parameters<typeof setup>[0] = {}, branches?: Item[]) {
        const ctx = branchSetup(opts, branches);
        const {id} = await ctx.core.reportTarget(STRANGER, branchReport(reason, subTargetId));
        ctx.notes.length = 0;
        return {...ctx, id: id!};
    }

    it('offers a closed branch three outcomes and a wrong address two: only the branch actions are accepted, and only for branch reports', async () => {
        const {core, id} = await filed('branch_wrong_address');
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'close_branch'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'scam'}), {error: 'INVALID_INPUT'});
        const closed = await filed('branch_closed');
        assert.deepEqual(await closed.core.decideReport(MOD, {id: closed.id, decision: 'confirm', action: 'scam'}), {error: 'INVALID_INPUT'});
        // And a store report refuses the branch actions.
        const plain = setup();
        const {id: storeReport} = await plain.core.reportTarget(STRANGER, report({reason: 'scam'}));
        assert.deepEqual(await plain.core.decideReport(MOD, {id: storeReport!, decision: 'confirm', action: 'delete_branch'}), {error: 'INVALID_INPUT'});
    });

    it('close_branch keeps the branch and marks it closed, audits it, tells the reporter, and leaves a store with a website open', async () => {
        const {core, db, id, notes, handled} = await filed();
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', action: 'close_branch', note: 'Called them'}), {id});
        assert.deepEqual(db.get('Report', id), {...db.get('Report', id)!, status: 'confirmed', decidedBy: MOD.sub, decisionNote: 'Called them'});
        const branch = db.get('Location', 'loc-1')!;
        assert.deepEqual([branch.closedAt, branch.deletedAt], ['2026-12-04T10:00:00.000Z', undefined]);
        const audit = db.rows('AuditLog').find(row => row.field === 'location')!;
        assert.deepEqual([audit.entityType, audit.entityId, audit.action, audit.newValue, audit.reason], ['Store', STORE, 'update', 'closed: Dam 1, Amsterdam', 'report: branch_closed']);
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['reportDecided', STRANGER.sub, {outcome: 'confirmed'}]]);
        assert.equal(handled.length, 1);
    });

    it('closes the store with the last open branch when it has no website: one transaction, the closed-store audit row, the owner told', async () => {
        const {core, db, notes} = branchSetup({store: {...LIVE_STORE, url: undefined}});
        const first = (await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-1'))).id!;
        const second = (await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-2'))).id!;
        notes.length = 0;

        await core.decideReport(MOD, {id: first, decision: 'confirm', action: 'close_branch'});
        assert.equal(db.get('Store', STORE)!.closedAt, undefined, 'one branch is still open');

        await core.decideReport(MOD, {id: second, decision: 'confirm', action: 'close_branch'});
        const store = db.get('Store', STORE)!;
        assert.equal(store.closedAt, '2026-12-04T10:00:00.000Z');
        assert.equal(store.published, true, 'closed, not offline');
        const audit = db.rows('AuditLog').find(row => row.field === 'closedAt')!;
        assert.deepEqual([audit.entityId, audit.newValue, audit.targetUserId], [STORE, '2026-12-04T10:00:00.000Z', OWNER.sub]);
        assert.deepEqual(notes.filter(note => note.to === OWNER.sub).map(note => note.type), ['storeClosed']);
    });

    it('does not count deleted branches as open, and a deleted last branch alone does not close the store', async () => {
        const {core, db} = branchSetup({store: {...LIVE_STORE, url: undefined}});
        db.put('Location', {...BRANCH_2, deletedAt: '2026-12-01T00:00:00.000Z'});
        const {id} = await core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-1'));
        await core.decideReport(MOD, {id: id!, decision: 'confirm', action: 'close_branch'});
        assert.ok(db.get('Store', STORE)!.closedAt, 'the only live branch is closed');

        const other = branchSetup({store: {...LIVE_STORE, url: undefined}});
        const del = (await other.core.reportTarget(STRANGER, branchReport('branch_closed', 'loc-1'))).id!;
        await other.core.decideReport(MOD, {id: del, decision: 'confirm', action: 'delete_branch'});
        assert.equal(other.db.get('Store', STORE)!.closedAt, undefined, 'deleting a branch is not closing the store');
    });

    it('delete_branch removes the branch (a soft delete) with its audit row, and tells the reporter', async () => {
        const {core, db, id, notes} = await filed('branch_not_a_shop');
        await assert.rejects(core.decideReport(OWNER, {id, decision: 'confirm', action: 'delete_branch'}), ForbiddenError);
        await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete_branch'});
        const branch = db.get('Location', 'loc-1')!;
        assert.deepEqual([branch.deletedAt, branch.closedAt], ['2026-12-04T10:00:00.000Z', undefined]);
        const audit = db.rows('AuditLog').find(row => row.field === 'location')!;
        assert.deepEqual([audit.action, audit.newValue, audit.reason, audit.actorId], ['delete', 'Dam 1, Amsterdam', 'report: branch_not_a_shop', MOD.sub]);
        assert.deepEqual(types(notes), ['reportDecided']);
    });

    it('confirming without an action only records the decision (and the note): the branch and the store stay as they were', async () => {
        const {core, db, id, notes} = await filed();
        await core.decideReport(MOD, {id, decision: 'confirm', note: 'Seen, nothing to do'});
        assert.deepEqual(db.get('Report', id), {...db.get('Report', id)!, status: 'confirmed', decisionNote: 'Seen, nothing to do'});
        assert.deepEqual(db.get('Location', 'loc-1'), BRANCH);
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.equal(db.rows('AuditLog').length, 0);
        assert.deepEqual(types(notes), ['reportDecided']);
    });

    it('dismissing leaves the branch alone', async () => {
        const {core, db, id} = await filed();
        await core.decideReport(MOD, {id, decision: 'dismiss', note: 'It is open'});
        assert.equal(db.get('Report', id)!.status, 'dismissed');
        assert.deepEqual(db.get('Location', 'loc-1'), BRANCH);
    });

    it('a report on a branch that is gone stays in the queue as removed: dismiss or confirm without an action, never an action', async () => {
        const {core, db, id} = await filed();
        const sibling = (await core.reportTarget(MOD, branchReport('branch_wrong_address', 'loc-1'))).id!;
        await core.decideReport(MOD, {id, decision: 'confirm', action: 'delete_branch'});

        const queue = await core.reviewQueue(MOD, {targetModule: 'Store'});
        assert.deepEqual(queue.map(item => [item.id, item.removed]), [[sibling, true]]);
        assert.deepEqual(await core.decideReport(MOD, {id: sibling, decision: 'confirm', action: 'delete_branch'}), {error: 'TARGET_NOT_FOUND'});
        assert.deepEqual(await core.decideReport(MOD, {id: sibling, decision: 'confirm', note: 'Gone already'}), {id: sibling});
        assert.equal(db.get('Report', sibling)!.status, 'confirmed');
        assert.equal(db.rows('AuditLog').filter(row => row.field === 'location').length, 1, 'no second delete');
    });
});

describe('feedback: a suggested branch', () => {
    const suggestBranch = (value: string, extra: Item = {}) => suggest('locations', value, extra);

    it('is verified against PDOK and kept as the resolved address, with the address itself next to it for the moment it is accepted', async () => {
        const {core, db, geo, notes} = branchSetup({}, [BRANCH]);
        const {id} = await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a', {note: 'Their second shop'}));
        assert.deepEqual(geo.calls, [{postcode: '3511LX', houseNumber: 9, houseLetter: 'A'}]);
        const row = db.get('Suggestion', id!)!;
        assert.equal(JSON.parse(row.proposedValue), 'Markt 9A, Utrecht');
        assert.deepEqual(JSON.parse(row.prepared), MARKT);
        assert.deepEqual([row.field, row.status, row.owner, row.note], ['locations', 'open', STRANGER.sub, 'Their second shop']);
        assert.deepEqual(types(notes), ['suggestionFiled']);
    });

    it('refuses what is not an address, what PDOK does not know and what it cannot check, as data, and writes nothing', async () => {
        const {core, db, geo} = branchSetup();
        for (const bad of ['Markt 9, Utrecht', 'nope', '1012JS', '1012JS 0', '1012JS 100000', '1012JS 1 a;b']) {
            assert.deepEqual(await core.suggestEdit(STRANGER, suggestBranch(bad)), {error: 'INVALID_INPUT'}, bad);
        }
        assert.deepEqual(await core.suggestEdit(STRANGER, suggestBranch('9999ZZ 1')), {error: 'UNVERIFIABLE'});
        geo.fail();
        assert.deepEqual(await core.suggestEdit(STRANGER, suggestBranch('1012JS 5')), {error: 'UNAVAILABLE'});
        assert.equal(db.rows('Suggestion').length, 0);
    });

    it('refuses an address the store already has as a branch (also a closed one), before PDOK is asked', async () => {
        const {core, geo, db} = branchSetup();
        assert.deepEqual(await core.suggestEdit(STRANGER, suggestBranch('1012 js 1')), {error: 'ALREADY_EXISTS'});
        assert.equal(geo.calls.length, 0);
        db.put('Location', {...BRANCH_2, closedAt: '2026-12-01T00:00:00.000Z'});
        assert.deepEqual(await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 A')), {error: 'ALREADY_EXISTS'});
        db.put('Location', {...BRANCH_2, deletedAt: '2026-12-01T00:00:00.000Z'});
        assert.ok((await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 A'))).id, 'a deleted branch is not there any more');
    });

    it('replaces the person\'s earlier open branch suggestion, like any other field', async () => {
        const {core, db} = branchSetup({}, [BRANCH]);
        await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        assert.equal(db.rows('Suggestion').length, 1);
    });

    it('the client cannot choose what is kept: only what PDOK resolved ends up as the value and the Location', async () => {
        const {core, db} = branchSetup({}, [BRANCH]);
        const {id} = await core.suggestEdit(STRANGER, {...suggestBranch('3511LX 9 a'), prepared: JSON.stringify({street: 'Evil', lat: 0, lng: 0})} as Item);
        assert.deepEqual(JSON.parse(db.get('Suggestion', id!)!.prepared), MARKT);
    });

    it('accepting creates the Location without exposing the suggester, audits it and tells the suggester', async () => {
        const {core, db, notes, handled} = branchSetup({}, [BRANCH]);
        const {id} = await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        notes.length = 0;
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {id});

        const created = db.rows('Location').find(row => row.id !== BRANCH.id && row.storeId === STORE)!;
        assert.deepEqual(
            [created.postcode, created.houseNumber, created.houseLetter, created.street, created.city, created.lat, created.lng, created.suggestedBy, created.approvedBy, created.closedAt],
            ['3511LX', 9, 'A', 'Markt', 'Utrecht', 52.09, 5.12, MOD.sub, MOD.sub, undefined],
        );
        assert.equal(db.get('Suggestion', id!)!.status, 'accepted');
        const audit = db.rows('AuditLog').find(row => row.field === 'location')!;
        assert.deepEqual([audit.entityType, audit.entityId, audit.newValue, audit.targetUserId, audit.actorId], ['Store', STORE, 'Markt 9A, Utrecht', STRANGER.sub, MOD.sub]);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['suggestionDecided', STRANGER.sub, {decision: 'accepted', field: 'locations'}]]);
        assert.equal(handled.length, 1);
    });

    it('accepting an address that became a branch meanwhile adds no second one', async () => {
        const {core, db} = branchSetup({}, [BRANCH]);
        const {id} = await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        db.put('Location', {...BRANCH_2});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {id});
        assert.equal(db.rows('Location').filter(row => row.storeId === STORE).length, 2);
    });

    it('declining uses the generic reasons and writes no Location; the suggester reads why', async () => {
        const {core, db, notes} = branchSetup({}, [BRANCH]);
        const {id} = await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        notes.length = 0;
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline', declineReason: 'duplicate'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'decline', declineReason: 'not_appropriate'}), {id});
        assert.deepEqual([db.get('Suggestion', id!)!.status, db.get('Suggestion', id!)!.declineReason], ['declined', 'not_appropriate']);
        assert.equal(db.rows('Location').filter(row => row.storeId === STORE).length, 1);
        assert.deepEqual(notes.map(note => [note.type, note.params]), [['suggestionDecided', {decision: 'declined', field: 'locations', reason: 'not_appropriate'}]]);
    });

    it('is shown to the moderators as the kept text, never marked outdated by the store\'s own branches', async () => {
        const {core} = branchSetup({}, [BRANCH]);
        await core.suggestEdit(STRANGER, suggestBranch('3511LX 9 a'));
        const [item] = await core.reviewQueue(MOD, {targetModule: 'Store'});
        assert.deepEqual([item!.field, item!.proposedValue, item!.outdated], ['locations', 'Markt 9A, Utrecht', false]);
    });
});
