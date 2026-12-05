import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {marshall, unmarshall} from '@aws-sdk/util-dynamodb';
import {dispatch, OPERATION_NAMES} from './dispatch';
import {
    createFeedback,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    REPORT_TARGET_INDEX,
    SUGGESTION_TARGET_INDEX,
} from './core';
import {createStoreTarget} from './targets/store';
import type {AdapterFactory, FeedbackTargetAdapter} from './targets/adapter';
import {ForbiddenError} from '../../shared/forbidden';

type Item = Record<string, any>;

// ── in-memory DynamoDB: just the commands and expression shapes the core uses ────────────────────────────────────

const KEYS: Record<string, string[]> = {Draft: ['entityType', 'entityId'], RateLimit: ['pk']};

function createFakeDynamo() {
    const tables = new Map<string, Map<string, Item>>();
    const table = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!;
    const keyOf = (name: string, source: Item) => (KEYS[name] ?? ['id']).map(k => source[k]).join('#');
    const values = (input: any): Item => (input.ExpressionAttributeValues ? unmarshall(input.ExpressionAttributeValues) : {});
    const nameOf = (input: any, token: string) => input.ExpressionAttributeNames?.[token] ?? token;
    const cancelled = () => Object.assign(new Error('Transaction cancelled'), {name: 'TransactionCanceledException'});

    function holds(input: any, existing: Item | undefined, condition?: string): boolean {
        if (!condition) return true;
        return condition.split(' AND ').every(part => {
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
            case 'UpdateItemCommand': {
                const key = keyOf(input.TableName, unmarshall(input.Key));
                const existing = table(input.TableName).get(key);
                if (!holds(input, existing, input.ConditionExpression)) {
                    throw Object.assign(new Error('The conditional request failed'), {name: 'ConditionalCheckFailedException'});
                }
                const next = applyUpdate(input, existing ?? unmarshall(input.Key));
                table(input.TableName).set(key, next);
                return {Attributes: marshall(next)};
            }
            case 'QueryCommand': {
                assert.ok([REPORT_TARGET_INDEX, SUGGESTION_TARGET_INDEX].includes(input.IndexName), `unknown index ${input.IndexName}`);
                const targetId = values(input)[':targetId'];
                return {Items: [...table(input.TableName).values()].filter(row => row.targetId === targetId).map(row => marshall(row))};
            }
            case 'ScanCommand':
                return {Items: [...table(input.TableName).values()].filter(row => matches(input, row)).map(row => marshall(row))};
            case 'TransactWriteItemsCommand': {
                const steps = input.TransactItems as any[];
                for (const step of steps) {
                    const [kind, spec] = Object.entries(step)[0] as [string, any];
                    const key = kind === 'Put' ? keyOf(spec.TableName, unmarshall(spec.Item)) : keyOf(spec.TableName, unmarshall(spec.Key));
                    if (!holds(spec, table(spec.TableName).get(key), spec.ConditionExpression)) throw cancelled();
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
        client: {send: async (command: any) => run(command)},
        put: (name: string, item: Item) => { table(name).set(keyOf(name, item), item); },
        rows: (name: string) => [...table(name).values()],
        get: (name: string, id: string) => table(name).get(id),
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
    const website = {refreshed: [] as string[], screenshots: [] as string[], favicon: 'https://shop.example/new.ico' as string | undefined};
    const core = createFeedback({
        dynamo: db.client as any, tables: T,
        notifier: {notify: async request => { notes.push(request); }, markHandled: async request => { handled.push(request); }},
        adapters: [createStoreTarget({
            tables: {store: 'Store', draft: 'Draft'},
            website: {
                fetchFavicon: async url => { website.refreshed.push(url); return website.favicon; },
                retakeScreenshot: async storeId => { website.screenshots.push(storeId); },
            },
        }), ...(opts.extraAdapters ?? [])],
        mayContribute: async sub => !opts.banned?.includes(sub),
        now: () => clock, newId: () => `id-${++n}`,
    });
    return {core, db, notes, handled, website, setClock: (iso: string) => { clock = new Date(iso); }};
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

    it('stores the report, alerts staff and tells the owner', async () => {
        const {core, db, notes} = setup();
        const result = await core.reportTarget(STRANGER, report({note: ' It closed '}));
        assert.deepEqual(result, {id: 'id-1'});
        const row = db.get('Report', 'id-1')!;
        assert.equal(row.status, 'open');
        assert.equal(row.owner, STRANGER.sub);
        assert.equal(row.note, 'It closed');
        assert.deepEqual(types(notes).sort(), ['reportFiled', 'reportReceived']);
        const received = notes.find(note => note.type === 'reportReceived');
        assert.equal(received.to, OWNER.sub);
        assert.deepEqual(received.params, {reason: 'closed'});
    });

    it('does not tell the owner about their own report', async () => {
        const {core, notes} = setup();
        await core.reportTarget(OWNER, report());
        assert.deepEqual(types(notes), ['reportFiled']);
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

    it('caps open items per person, except for the owner and staff acting on a store', async () => {
        const {core, db} = setup();
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('Report', reportRow(`old-${i}`, OTHER_STORE, STRANGER.sub));
        assert.deepEqual(await core.reportTarget(STRANGER, report()), {error: 'TOO_MANY_OPEN'});
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('Report', reportRow(`own-${i}`, OTHER_STORE, OWNER.sub));
        assert.deepEqual(await core.reportTarget(OWNER, report()), {id: 'id-1'});
    });

    it('limits sends per hour and starts over the next hour', async () => {
        const {core, setClock} = setup();
        for (let i = 0; i < MAX_SENDS_PER_HOUR; i++) assert.ok((await core.reportTarget(OWNER, report())).id);
        assert.deepEqual(await core.reportTarget(OWNER, report()), {error: 'RATE_LIMITED', retryAfter: 3600});
        setClock('2026-12-04T11:00:01.000Z');
        assert.ok((await core.reportTarget(OWNER, report())).id);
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

    it('stores the proposal with the live value as its base, and alerts staff and the owner', async () => {
        const {core, db, notes} = setup();
        assert.deepEqual(await core.suggestEdit(STRANGER, suggest('name', ' New name ')), {id: 'id-1'});
        const row = db.get('Suggestion', 'id-1')!;
        assert.equal(JSON.parse(row.proposedValue), 'New name');
        assert.equal(JSON.parse(row.baseValue), 'Shop');
        assert.equal(row.status, 'open');
        assert.deepEqual(types(notes).sort(), ['suggestionFiled', 'suggestionReceived']);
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
        await core.suggestEdit(OWNER, suggest('name', 'Owner name'));
        await core.suggestEdit(STRANGER, suggest('name', 'Second'));
        const names = db.rows('Suggestion').filter(row => row.field === 'name').map(row => JSON.parse(row.proposedValue)).sort();
        assert.deepEqual(names, ['Owner name', 'Second']);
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

    it('only the store\'s owner or staff may decide', async () => {
        const {core, id} = await filed('closed');
        await assert.rejects(core.decideReport(STRANGER, {id, decision: 'confirm'}), ForbiddenError);
        await assert.rejects(core.decideReport(undefined, {id, decision: 'confirm'}), ForbiddenError);
    });

    it('a Draft-only owner counts as owner too', async () => {
        const {core, id} = await filed('closed', {}, {store: {...LIVE_STORE, owner: 'someone'}, draft: {entityType: 'Store', entityId: STORE, owner: OWNER.sub, payload: '{}'}});
        assert.deepEqual(await core.decideReport(OWNER, {id, decision: 'dismiss'}), {id});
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
        await core.decideReport(OWNER, {id, decision: 'confirm'});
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

    it('the moderator may pick another reason than the report\'s', async () => {
        const {core, db, id} = await filed('scam');
        await core.decideReport(ADMIN, {id, decision: 'confirm', unpublishReason: 'not_a_store'});
        assert.equal(db.get('Store', STORE)!.unpublishedReason, 'not_a_store');
    });

    it('an owner confirming a scam report on their own store goes offline without a reason or a banner', async () => {
        const {core, db, id, notes} = await filed('scam', {}, {store: {...LIVE_STORE, unpublishedReason: 'duplicate', unpublishedNote: 'stale'}});
        await core.decideReport(OWNER, {id, decision: 'confirm'});
        const store = db.get('Store', STORE)!;
        assert.equal(store.published, false);
        assert.equal(store.unpublishedReason, undefined);
        assert.equal(store.unpublishedNote, undefined);
        assert.ok(!types(notes).includes('unpublished'));
    });

    it('dismissing changes nothing on the store and tells the author', async () => {
        const {core, db, id, notes} = await filed('closed');
        await core.decideReport(OWNER, {id, decision: 'dismiss', note: 'We are open'});
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.equal(db.get('Report', id)!.status, 'dismissed');
        assert.deepEqual(notes.map(note => [note.type, note.params]), [['reportDecided', {outcome: 'dismissed'}]]);
    });

    it('the first decision wins', async () => {
        const {core, id} = await filed('closed');
        assert.deepEqual(await core.decideReport(OWNER, {id, decision: 'dismiss'}), {id});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {error: 'ALREADY_DECIDED'});
    });

    it('refuses bad input and unknown reports as data', async () => {
        const {core, id} = await filed('closed');
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'maybe'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm', note: 'x'.repeat(301)}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideReport(MOD, {id: 'ghost', decision: 'confirm'}), {error: 'NOT_FOUND'});
    });

    it('confirming a report of a store that is gone is refused, dismissing it works', async () => {
        const {core, db, id} = await filed('closed');
        db.put('Store', {...LIVE_STORE, deletedAt: 'x'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {error: 'TARGET_NOT_FOUND'});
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

    it('only the store\'s owner or staff may decide', async () => {
        const {core, id} = await suggested('name', 'New');
        await assert.rejects(core.decideSuggestion(STRANGER, {id, decision: 'accept'}), ForbiddenError);
    });

    it('accepting writes the live field at once, audits old and new, and tells the author', async () => {
        const {core, db, id, notes, handled} = await suggested('name', 'New name');
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'accept'}), {id});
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
        await core.decideSuggestion(OWNER, {id, decision: 'accept'});
        assert.equal(JSON.parse(db.draft(STORE)!.payload).description, 'Better text');
        assert.equal(db.draft(STORE)!.conflictFields, undefined);
    });

    it('keeps the draft\'s own value when the owner changed that field, and marks the conflict', async () => {
        const {core, db, id} = await suggested('description', 'Better text', {draft: DRAFT({name: 'Shop', description: 'My own rewrite'})});
        await core.decideSuggestion(OWNER, {id, decision: 'accept'});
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
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'accept'}), {id});
        assert.equal(db.get('Suggestion', id)!.status, 'accepted');
        assert.equal(db.rows('AuditLog').length, 0);
    });

    it('declining needs a reason, keeps the store as it is and tells the author why', async () => {
        const {core, db, id, notes} = await suggested('name', 'New name');
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline', declineReason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline', declineReason: 'incorrect'}), {id});
        assert.equal(db.get('Store', STORE)!.name, 'Shop');
        assert.deepEqual([db.get('Suggestion', id)!.status, db.get('Suggestion', id)!.declineReason], ['declined', 'incorrect']);
        assert.deepEqual(notes[0].params, {decision: 'declined', field: 'name', reason: 'incorrect'});
    });

    it('the first decision wins; accepting one suggestion leaves the others open (they turn outdated)', async () => {
        const {core, db, id} = await suggested('name', 'First');
        const second = (await core.suggestEdit({sub: 'third', groups: ['User']}, suggest('name', 'Second'))).id!;
        await core.decideSuggestion(OWNER, {id, decision: 'accept'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {error: 'ALREADY_DECIDED'});
        assert.equal(db.get('Suggestion', second)!.status, 'open');
        const open = await core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE});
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
        assert.deepEqual(await core.operations.unpublishStore!(MOD, {storeId: STORE, reason: 'other'}), {error: 'NO_CHANGE'});
    });

    it('an owner unpublishing their own store gives no reason and wipes an older banner', async () => {
        const {core, db, notes} = setup({store: {...LIVE_STORE, unpublishedReason: 'scam', unpublishedNote: 'old', unpublishedAt: 'x', duplicateOfStoreId: 'y'}});
        assert.deepEqual(await core.operations.unpublishStore!(OWNER, {storeId: STORE}), {id: STORE});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.published, store.unpublishedReason, store.unpublishedNote, store.unpublishedAt, store.duplicateOfStoreId], [false, undefined, undefined, undefined, undefined]);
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

    it('targetFeedback shows the owner (and staff) the open items of that store only, never to a stranger', async () => {
        const {core} = setup();
        const reportId = (await core.reportTarget(STRANGER, report())).id!;
        const decided = (await core.reportTarget(STRANGER, report({reason: 'other'}))).id!;
        await core.decideReport(OWNER, {id: decided, decision: 'dismiss'});
        const suggestionId = (await core.suggestEdit(STRANGER, suggest('tags', ['t1', 't9']))).id!;
        const items = await core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE});
        assert.deepEqual(items.map(item => [item.id, item.kind]), [[reportId, 'report'], [suggestionId, 'suggestion']]);
        const suggestionItem = items[1];
        assert.deepEqual(JSON.parse(suggestionItem.proposedValue!), ['t1', 't9']);
        assert.deepEqual(JSON.parse(suggestionItem.baseValue!), ['t1']);
        assert.equal(suggestionItem.outdated, false);
        assert.equal((await core.targetFeedback(MOD, {targetModule: 'Store', targetId: STORE})).length, 2);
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
            operations: {reopenStore: fake('reopenStore'), unpublishStore: fake('unpublishStore')},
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
const noteAdapter = (log: string[] = []): AdapterFactory => (): FeedbackTargetAdapter => ({
    module: NOTE_MODULE,
    targetKind: 'note',
    reasons: ['spam', 'other'],
    relatedReasons: [],
    suggestible: {},
    loadLive: async id => (id === 'note-1' ? {id, owner: 'note-owner', published: true} : undefined),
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
        assert.deepEqual((await core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE})).map(item => item.id).sort(), [storeReport, storeEdit].sort());
        assert.ok(!(await core.reviewQueue(MOD, {targetModule: 'Store'})).some(item => item.id === 'clash'));
        // Items carry the module and the target (the frontend needs both).
        const [first] = await core.targetFeedback(OWNER, {targetModule: 'Store', targetId: STORE});
        assert.deepEqual([first!.targetModule, first!.targetId], ['Store', STORE]);
    });

    it('refuses two adapters for one module and two operations of one name', () => {
        const dynamo = createFakeDynamo().client as any;
        const store = createStoreTarget({tables: {store: 'Store', draft: 'Draft'}});
        assert.throws(() => createFeedback({dynamo, tables: T, adapters: [store, store]}), /Two feedback adapters for Store/);
        const withOps = (module: string): AdapterFactory => env => ({...noteAdapter()(env), module, operations: {shared: async () => ({})}});
        assert.throws(() => createFeedback({dynamo, tables: T, adapters: [withOps('A'), withOps('B')]}), /Two feedback operations named shared/);
    });
});
