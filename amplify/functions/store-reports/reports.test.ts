import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {marshall, unmarshall} from '@aws-sdk/util-dynamodb';
import {dispatch, OPERATION_NAMES} from './dispatch';
import {
    createStoreReports,
    MAX_OPEN_ITEMS,
    MAX_SENDS_PER_HOUR,
    REPORT_STORE_INDEX,
    SUGGESTION_STORE_INDEX,
} from './reports';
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
                assert.ok([REPORT_STORE_INDEX, SUGGESTION_STORE_INDEX].includes(input.IndexName), `unknown index ${input.IndexName}`);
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

const T = {store: 'Store', draft: 'Draft', report: 'StoreReport', suggestion: 'StoreSuggestion', audit: 'AuditLog', rateLimit: 'RateLimit'};

const LIVE_STORE = {
    id: STORE, name: 'Shop', url: 'https://shop.example', description: 'Old text', owner: OWNER.sub, published: true,
    priceRange: 'budget', paymentMethods: ['ideal'], tagIds: ['t1'], customerServiceLanguages: ['nl'], shipFrom: ['eu'],
};

function setup(opts: { store?: Item | null; draft?: Item | null; at?: string; banned?: string[] } = {}) {
    const db = createFakeDynamo();
    if (opts.store !== null) db.put('Store', opts.store ?? LIVE_STORE);
    db.put('Store', {id: OTHER_STORE, name: 'Other', owner: 'someone', published: true});
    if (opts.draft) db.put('Draft', opts.draft);
    let clock = new Date(opts.at ?? '2026-12-04T10:00:00.000Z');
    let n = 0;
    const notes: any[] = [];
    const handled: any[] = [];
    const website = {refreshed: [] as string[], screenshots: [] as string[], favicon: 'https://shop.example/new.ico' as string | undefined};
    const core = createStoreReports({
        dynamo: db.client as any, tables: T,
        notifier: {notify: async request => { notes.push(request); }, markHandled: async request => { handled.push(request); }},
        website: {
            fetchFavicon: async url => { website.refreshed.push(url); return website.favicon; },
            retakeScreenshot: async storeId => { website.screenshots.push(storeId); },
        },
        mayContribute: async sub => !opts.banned?.includes(sub),
        now: () => clock, newId: () => `id-${++n}`,
    });
    return {core, db, notes, handled, website, setClock: (iso: string) => { clock = new Date(iso); }};
}

const report = (extra: Item = {}) => ({storeId: STORE, reason: 'closed', ...extra});
const suggest = (field: string, value: unknown, extra: Item = {}) => ({storeId: STORE, field, proposedValue: JSON.stringify(value), ...extra});
const types = (notes: any[]) => notes.map(note => note.type);

describe('store-reports: reportStore', () => {
    it('refuses guests and callers without a sub', async () => {
        const {core} = setup();
        await assert.rejects(core.reportStore(undefined, report()), ForbiddenError);
        await assert.rejects(core.reportStore({groups: []}, report()), ForbiddenError);
    });

    it('refuses a person the ban seam turned away', async () => {
        const {core} = setup({banned: [STRANGER.sub]});
        await assert.rejects(core.reportStore(STRANGER, report()), ForbiddenError);
    });

    it('validates reason, note and the duplicate target', async () => {
        const {core} = setup();
        for (const args of [
            report({reason: 'nope'}), report({note: 'x'.repeat(301)}), report({storeId: ''}),
            report({reason: 'duplicate'}), report({reason: 'duplicate', duplicateOfStoreId: STORE}),
            report({reason: 'duplicate', duplicateOfStoreId: 'ghost'}),
        ]) assert.deepEqual(await core.reportStore(STRANGER, args), {error: 'INVALID_INPUT'});
    });

    it('stores the report, alerts staff and tells the owner', async () => {
        const {core, db, notes} = setup();
        const result = await core.reportStore(STRANGER, report({note: ' It closed '}));
        assert.deepEqual(result, {id: 'id-1'});
        const row = db.get('StoreReport', 'id-1')!;
        assert.equal(row.status, 'open');
        assert.equal(row.owner, STRANGER.sub);
        assert.equal(row.note, 'It closed');
        assert.deepEqual(types(notes).sort(), ['storeReportFiled', 'storeReportReceived']);
        const received = notes.find(note => note.type === 'storeReportReceived');
        assert.equal(received.to, OWNER.sub);
        assert.deepEqual(received.params, {reason: 'closed'});
    });

    it('does not tell the owner about their own report', async () => {
        const {core, notes} = setup();
        await core.reportStore(OWNER, report());
        assert.deepEqual(types(notes), ['storeReportFiled']);
    });

    it('keeps a duplicate report pointing at the other store', async () => {
        const {core, db} = setup();
        await core.reportStore(STRANGER, report({reason: 'duplicate', duplicateOfStoreId: OTHER_STORE}));
        assert.equal(db.get('StoreReport', 'id-1')!.duplicateOfStoreId, OTHER_STORE);
    });

    it('hides unknown, deleted and offline stores from strangers, but not from staff', async () => {
        for (const store of [null, {...LIVE_STORE, deletedAt: 'x'}, {...LIVE_STORE, published: false}]) {
            const {core} = setup({store});
            assert.deepEqual(await core.reportStore(STRANGER, report()), {error: 'STORE_NOT_FOUND'});
        }
        const {core} = setup({store: {...LIVE_STORE, published: false}});
        assert.deepEqual(await core.reportStore(MOD, report()), {id: 'id-1'});
    });

    it('says NO_CHANGE for a closed or website_dead report that would change nothing', async () => {
        const {core} = setup({store: {...LIVE_STORE, closedAt: 'x', websiteDownAt: 'y'}});
        assert.deepEqual(await core.reportStore(STRANGER, report()), {error: 'NO_CHANGE'});
        assert.deepEqual(await core.reportStore(STRANGER, report({reason: 'website_dead'})), {error: 'NO_CHANGE'});
        const {url: _url, ...withoutWebsite} = LIVE_STORE;
        const noWebsite = setup({store: withoutWebsite});
        assert.deepEqual(await noWebsite.core.reportStore(STRANGER, report({reason: 'website_dead'})), {error: 'NO_CHANGE'});
    });

    it('allows several open reports on one store from one person (the cap is per person)', async () => {
        const {core} = setup();
        assert.deepEqual(await core.reportStore(STRANGER, report()), {id: 'id-1'});
        assert.deepEqual(await core.reportStore(STRANGER, report({reason: 'scam'})), {id: 'id-2'});
    });

    it('caps open items per person, except for the owner and staff acting on a store', async () => {
        const {core, db} = setup();
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('StoreReport', {id: `old-${i}`, storeId: OTHER_STORE, status: 'open', owner: STRANGER.sub});
        assert.deepEqual(await core.reportStore(STRANGER, report()), {error: 'TOO_MANY_OPEN'});
        for (let i = 0; i < MAX_OPEN_ITEMS; i++) db.put('StoreReport', {id: `own-${i}`, storeId: OTHER_STORE, status: 'open', owner: OWNER.sub});
        assert.deepEqual(await core.reportStore(OWNER, report()), {id: 'id-1'});
    });

    it('limits sends per hour and starts over the next hour', async () => {
        const {core, setClock} = setup();
        for (let i = 0; i < MAX_SENDS_PER_HOUR; i++) assert.ok((await core.reportStore(OWNER, report())).id);
        assert.deepEqual(await core.reportStore(OWNER, report()), {error: 'RATE_LIMITED', retryAfter: 3600});
        setClock('2026-12-04T11:00:01.000Z');
        assert.ok((await core.reportStore(OWNER, report())).id);
    });
});

describe('store-reports: suggestStoreEdit', () => {
    it('validates the field, the value shape and the note', async () => {
        const {core} = setup();
        for (const args of [
            suggest('colour', 'red'), suggest('name', ''), suggest('name', 'x'.repeat(121)), suggest('name', 5),
            suggest('tags', []), suggest('paymentMethods', []), suggest('shipFrom', 'eu'), suggest('shipFrom', ['mars']), suggest('priceRange', 'cheap'), suggest('url', 'not a url'),
            suggest('name', 'New', {note: 'x'.repeat(301)}),
        ]) assert.deepEqual(await core.suggestStoreEdit(STRANGER, args), {error: 'INVALID_INPUT'}, JSON.stringify(args));
    });

    it('stores the proposal with the live value as its base, and alerts staff and the owner', async () => {
        const {core, db, notes} = setup();
        assert.deepEqual(await core.suggestStoreEdit(STRANGER, suggest('name', ' New name ')), {id: 'id-1'});
        const row = db.get('StoreSuggestion', 'id-1')!;
        assert.equal(JSON.parse(row.proposedValue), 'New name');
        assert.equal(JSON.parse(row.baseValue), 'Shop');
        assert.equal(row.status, 'open');
        assert.deepEqual(types(notes).sort(), ['storeSuggestionFiled', 'storeSuggestionReceived']);
    });

    it('normalises a website like the editor does, and refuses an unusable one', async () => {
        const {core, db} = setup();
        await core.suggestStoreEdit(STRANGER, suggest('url', 'new-shop.example'));
        assert.equal(JSON.parse(db.get('StoreSuggestion', 'id-1')!.proposedValue), 'https://new-shop.example');
        assert.deepEqual(await core.suggestStoreEdit(STRANGER, suggest('url', 'localhost')), {error: 'INVALID_INPUT'});
    });

    it('says NO_CHANGE when the value is what the store already says (lists ignore order)', async () => {
        const {core} = setup({store: {...LIVE_STORE, shipFrom: ['eu', 'china']}});
        assert.deepEqual(await core.suggestStoreEdit(STRANGER, suggest('name', 'Shop')), {error: 'NO_CHANGE'});
        assert.deepEqual(await core.suggestStoreEdit(STRANGER, suggest('shipFrom', ['china', 'eu'])), {error: 'NO_CHANGE'});
    });

    it('lets a person clear an option, and a list gets its duplicates dropped', async () => {
        const {core, db} = setup();
        assert.ok((await core.suggestStoreEdit(STRANGER, suggest('priceRange', null))).id);
        assert.ok((await core.suggestStoreEdit(STRANGER, suggest('languages', ['en', 'en', 'nl']))).id);
        assert.deepEqual(JSON.parse(db.get('StoreSuggestion', 'id-2')!.proposedValue), ['en', 'nl']);
    });

    it('replaces the same person\'s open suggestion for the same field, not other people\'s or other fields', async () => {
        const {core, db} = setup();
        await core.suggestStoreEdit(STRANGER, suggest('name', 'First'));
        await core.suggestStoreEdit(STRANGER, suggest('description', 'Other field'));
        await core.suggestStoreEdit(OWNER, suggest('name', 'Owner name'));
        await core.suggestStoreEdit(STRANGER, suggest('name', 'Second'));
        const names = db.rows('StoreSuggestion').filter(row => row.field === 'name').map(row => JSON.parse(row.proposedValue)).sort();
        assert.deepEqual(names, ['Owner name', 'Second']);
        assert.equal(db.rows('StoreSuggestion').length, 3);
    });
});

describe('store-reports: decideReport', () => {
    async function filed(reason: string, extra: Item = {}, opts: Parameters<typeof setup>[0] = {}) {
        const ctx = setup(opts);
        const {id} = await ctx.core.reportStore(STRANGER, report({reason, ...extra}));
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
        const row = db.get('StoreReport', id)!;
        assert.deepEqual([row.status, row.decidedBy, row.decisionNote], ['confirmed', MOD.sub, 'Checked']);
        assert.deepEqual(db.rows('AuditLog').map(audit => [audit.entityId, audit.field, audit.actorId]), [[STORE, 'closedAt', MOD.sub]]);
        assert.deepEqual(types(notes).sort(), ['storeClosed', 'storeReportDecided']);
        assert.deepEqual(notes.find(note => note.type === 'storeReportDecided').params, {outcome: 'confirmed'});
        assert.deepEqual(handled, [{module: 'Store', target: {kind: 'storeReport', id}, by: {id: MOD.sub, name: 'modmod'}}]);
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
        assert.equal(db.get('StoreReport', id)!.status, 'confirmed');
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.equal(db.get('Store', STORE)!.published, true);
    });

    it('confirming a duplicate by a moderator unpublishes with the reason, note and the other store, and tells the owner why', async () => {
        const {core, db, id, notes} = await filed('duplicate', {duplicateOfStoreId: OTHER_STORE});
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
        assert.equal(db.get('StoreReport', id)!.status, 'dismissed');
        assert.deepEqual(notes.map(note => [note.type, note.params]), [['storeReportDecided', {outcome: 'dismissed'}]]);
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
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'confirm'}), {error: 'STORE_NOT_FOUND'});
        assert.deepEqual(await core.decideReport(MOD, {id, decision: 'dismiss'}), {id});
    });
});

describe('store-reports: decideSuggestion', () => {
    const DRAFT = (payload: Item, extra: Item = {}) => ({
        entityType: 'Store', entityId: STORE, owner: OWNER.sub, updatedAt: '2026-12-01T00:00:00.000Z', payload: JSON.stringify(payload), ...extra,
    });

    async function suggested(field: string, value: unknown, opts: Parameters<typeof setup>[0] = {}) {
        const ctx = setup(opts);
        const {id} = await ctx.core.suggestStoreEdit(STRANGER, suggest(field, value));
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
        assert.equal(db.get('StoreSuggestion', id)!.status, 'accepted');
        const [audit] = db.rows('AuditLog');
        assert.deepEqual([audit.field, audit.oldValue, audit.newValue, audit.targetUserId], ['name', 'Shop', 'New name', STRANGER.sub]);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['storeSuggestionDecided', STRANGER.sub, {decision: 'accepted', field: 'name'}]]);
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
        assert.equal(db.get('StoreSuggestion', id)!.status, 'accepted');
        assert.equal(db.rows('AuditLog').length, 0);
    });

    it('declining needs a reason, keeps the store as it is and tells the author why', async () => {
        const {core, db, id, notes} = await suggested('name', 'New name');
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline', declineReason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.decideSuggestion(OWNER, {id, decision: 'decline', declineReason: 'incorrect'}), {id});
        assert.equal(db.get('Store', STORE)!.name, 'Shop');
        assert.deepEqual([db.get('StoreSuggestion', id)!.status, db.get('StoreSuggestion', id)!.declineReason], ['declined', 'incorrect']);
        assert.deepEqual(notes[0].params, {decision: 'declined', field: 'name', reason: 'incorrect'});
    });

    it('the first decision wins; accepting one suggestion leaves the others open (they turn outdated)', async () => {
        const {core, db, id} = await suggested('name', 'First');
        const second = (await core.suggestStoreEdit({sub: 'third', groups: ['User']}, suggest('name', 'Second'))).id!;
        await core.decideSuggestion(OWNER, {id, decision: 'accept'});
        assert.deepEqual(await core.decideSuggestion(MOD, {id, decision: 'accept'}), {error: 'ALREADY_DECIDED'});
        assert.equal(db.get('StoreSuggestion', second)!.status, 'open');
        const open = await core.storeFeedback(OWNER, {storeId: STORE});
        assert.deepEqual(open.map(item => [item.id, item.outdated]), [[second, true]]);
    });
});

describe('store-reports: reopenStore and unpublishStore', () => {
    it('reopening clears closedAt, audits it and tells the owner when a moderator did it', async () => {
        const {core, db, notes} = setup({store: {...LIVE_STORE, closedAt: 'x'}});
        assert.deepEqual(await core.reopenStore(MOD, {storeId: STORE}), {id: STORE});
        assert.equal(db.get('Store', STORE)!.closedAt, undefined);
        assert.deepEqual(types(notes), ['storeReopened']);
        assert.equal(db.rows('AuditLog').length, 1);
        assert.deepEqual(await core.reopenStore(MOD, {storeId: STORE}), {error: 'NO_CHANGE'});
    });

    it('only the owner or staff may reopen', async () => {
        const {core} = setup({store: {...LIVE_STORE, closedAt: 'x'}});
        await assert.rejects(core.reopenStore(STRANGER, {storeId: STORE}), ForbiddenError);
        assert.deepEqual(await core.reopenStore(OWNER, {storeId: STORE}), {id: STORE});
    });

    it('a moderator unpublishing someone else\'s store must give a valid reason, and the owner is told', async () => {
        const {core, db, notes} = setup();
        assert.deepEqual(await core.unpublishStore(MOD, {storeId: STORE}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.unpublishStore(MOD, {storeId: STORE, reason: 'bogus'}), {error: 'INVALID_INPUT'});
        assert.deepEqual(await core.unpublishStore(MOD, {storeId: STORE, reason: 'not_a_store', note: 'Blog'}), {id: STORE});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.published, store.unpublishedReason, store.unpublishedNote], [false, 'not_a_store', 'Blog']);
        assert.deepEqual(notes.map(note => [note.type, note.to, note.params]), [['unpublished', OWNER.sub, {reason: 'not_a_store'}]]);
        assert.deepEqual(await core.unpublishStore(MOD, {storeId: STORE, reason: 'other'}), {error: 'NO_CHANGE'});
    });

    it('an owner unpublishing their own store gives no reason and wipes an older banner', async () => {
        const {core, db, notes} = setup({store: {...LIVE_STORE, unpublishedReason: 'scam', unpublishedNote: 'old', unpublishedAt: 'x', duplicateOfStoreId: 'y'}});
        assert.deepEqual(await core.unpublishStore(OWNER, {storeId: STORE}), {id: STORE});
        const store = db.get('Store', STORE)!;
        assert.deepEqual([store.published, store.unpublishedReason, store.unpublishedNote, store.unpublishedAt, store.duplicateOfStoreId], [false, undefined, undefined, undefined, undefined]);
        assert.equal(notes.length, 0);
    });

    it('a moderator who owns the store needs no reason, a stranger may not unpublish it at all', async () => {
        const {core} = setup({store: {...LIVE_STORE, owner: MOD.sub}});
        assert.deepEqual(await core.unpublishStore(MOD, {storeId: STORE}), {id: STORE});
        const other = setup();
        await assert.rejects(other.core.unpublishStore(STRANGER, {storeId: STORE}), ForbiddenError);
    });
});

describe('store-reports: dismissFeedback, storeFeedback and reviewQueue', () => {
    it('only the author clears their own report or suggestion', async () => {
        const {core, db} = setup();
        const reportId = (await core.reportStore(STRANGER, report())).id!;
        const suggestionId = (await core.suggestStoreEdit(STRANGER, suggest('name', 'New'))).id!;
        await assert.rejects(core.dismissFeedback(MOD, {id: reportId, kind: 'report'}), ForbiddenError);
        assert.equal(await core.dismissFeedback(STRANGER, {id: reportId, kind: 'report'}), true);
        assert.equal(await core.dismissFeedback(STRANGER, {id: suggestionId, kind: 'suggestion'}), true);
        assert.equal(await core.dismissFeedback(STRANGER, {id: reportId, kind: 'report'}), false);
        assert.equal(db.rows('StoreReport').length + db.rows('StoreSuggestion').length, 0);
        await assert.rejects(core.dismissFeedback(STRANGER, {id: reportId, kind: 'nope'}));
    });

    it('storeFeedback shows the owner (and staff) the open items of that store only, never to a stranger', async () => {
        const {core} = setup();
        const reportId = (await core.reportStore(STRANGER, report())).id!;
        const decided = (await core.reportStore(STRANGER, report({reason: 'other'}))).id!;
        await core.decideReport(OWNER, {id: decided, decision: 'dismiss'});
        const suggestionId = (await core.suggestStoreEdit(STRANGER, suggest('tags', ['t1', 't9']))).id!;
        const items = await core.storeFeedback(OWNER, {storeId: STORE});
        assert.deepEqual(items.map(item => [item.id, item.kind]), [[reportId, 'report'], [suggestionId, 'suggestion']]);
        const suggestionItem = items[1];
        assert.deepEqual(JSON.parse(suggestionItem.proposedValue!), ['t1', 't9']);
        assert.deepEqual(JSON.parse(suggestionItem.baseValue!), ['t1']);
        assert.equal(suggestionItem.outdated, false);
        assert.equal((await core.storeFeedback(MOD, {storeId: STORE})).length, 2);
        await assert.rejects(core.storeFeedback(STRANGER, {storeId: STORE}), ForbiddenError);
    });

    it('reviewQueue is for staff only and lists everything open, oldest first, with outdated suggestions flagged', async () => {
        const {core, db, setClock} = setup();
        await assert.rejects(core.reviewQueue(OWNER), ForbiddenError);
        await assert.rejects(core.reviewQueue(undefined), ForbiddenError);
        const first = (await core.suggestStoreEdit(STRANGER, suggest('name', 'First'))).id!;
        setClock('2026-12-04T10:05:00.000Z');
        const second = (await core.reportStore(STRANGER, report())).id!;
        db.put('Store', {...LIVE_STORE, name: 'Changed since'});
        const queue = await core.reviewQueue(ADMIN);
        assert.deepEqual(queue.map(item => [item.id, item.kind, item.outdated]), [[first, 'suggestion', true], [second, 'report', undefined]]);
    });
});

describe('store-reports: the handler dispatch', () => {
    it('answers every operation of the schema by event.fieldName (Amplify sends no event.info)', async () => {
        const calls: string[] = [];
        const reports: any = Object.fromEntries(OPERATION_NAMES.map(name => [name, async (identity: unknown, args: Item) => { calls.push(`${name}:${JSON.stringify(args)}`); return true; }]));
        for (const name of OPERATION_NAMES) {
            await dispatch(reports, {typeName: 'Mutation', fieldName: name, arguments: {n: name}, identity: STRANGER});
        }
        // reviewQueue takes no arguments: the queue is the same for every moderator.
        assert.deepEqual(calls, OPERATION_NAMES.map(name => `${name}:${name === 'reviewQueue' ? undefined : JSON.stringify({n: name})}`));
        await assert.rejects(dispatch(reports, {typeName: 'Mutation', fieldName: 'nope', arguments: {}}), /Unknown operation nope/);
    });

    it('passes the identity and arguments through to the real core', async () => {
        const {core} = setup();
        const result = await dispatch(core, {typeName: 'Mutation', fieldName: 'reportStore', arguments: report(), identity: STRANGER});
        assert.deepEqual(result, {id: 'id-1'});
    });
});
