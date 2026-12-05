import {randomUUID} from 'crypto';
import {createDynamo, deleteStep, ID_EXISTS, insertStep, isConditionFailed, patchStep, removeStep} from '../../../../generic/shared/dynamo';
import type {DocumentSender, TransactStep} from '../../../../generic/shared/dynamo';
import {callerOf} from '../../../../generic/shared/caller';
import type {Caller} from '../../../../generic/shared/caller';
import {ForbiddenError} from '../../../../generic/shared/forbidden';
import type {HandledRequest} from '../../../../generic/shared/notify';
import {reportError} from '../../../../generic/shared/sentry';
import type {NotificationRequest} from '../../../../../../src/modules/notifications/registry';

/**
 * Pure core of the store-locations Lambda (spec: brainstorms/2026-12-04-store-locations-spec.md, section 3). All
 * logic lives here; DynamoDB, the geocoder, the clock and the table names are injected so tests run without AWS.
 * Who owns a store is decided HERE from the stored rows and the caller's Cognito identity, never from arguments.
 */

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export const REJECT_REASONS = ['duplicate', 'not_a_shop', 'wrong_address', 'other'] as const;
export const FLAG_REASONS = ['closed', 'wrong_address', 'not_a_shop', 'other'] as const;
export const MAX_PENDING_SUGGESTIONS = 20;
export const MAX_ADDS_PER_HOUR = 30;
export const MAX_LOOKUPS_PER_HOUR = 240;
export const MAX_LABEL_LENGTH = 60;
export const MAX_NOTE_LENGTH = 200;
export const MAX_REASON_LENGTH = 500;
export const MAX_ADDITION_LENGTH = 8;

/** Secondary indexes Amplify creates for `index('storeId')` (name: pluralised lower-camel model + `By` + field). */
export const LOCATION_STORE_INDEX = 'locationsByStoreId';
export const SUGGESTION_STORE_INDEX = 'locationSuggestionsByStoreId';

const POSTCODE_PATTERN = /^[1-9][0-9]{3}\s?[A-Za-z]{2}$/;
const ADDITION_PATTERN = /^[A-Za-z0-9-]{1,8}$/;
const HOUR_SECONDS = 3600;

export interface AddressQuery {
    /** Normalised: `1234AB`. */
    postcode: string;
    houseNumber: number;
    /** One upper-case letter. */
    houseLetter?: string;
    houseNumberAddition?: string;
}

export interface Address extends AddressQuery {
    street: string;
    city: string;
    lat: number;
    lng: number;
}

export type GeocodeResult = { found: true; address: Address } | { found: false };

/** Turns a postcode + house number into an address. Throws when the service is unreachable (see pdok.ts). */
export interface Geocoder {
    lookup(query: AddressQuery): Promise<GeocodeResult>;
}

export interface TableNames {
    location: string;
    suggestion: string;
    flag: string;
    store: string;
    draft: string;
    audit: string;
    /** Plain CDK table (`pk` string, TTL on `expiresAt`): the per-user hourly addLocation counter. */
    rateLimit: string;
}

/** What the Lambda tells the notification system (`notify()` / `markHandled()` of amplify/modules/generic/shared/notify.ts). */
export interface Notifier {
    notify(request: NotificationRequest): Promise<void>;
    markHandled(request: HandledRequest): Promise<void>;
}

export interface LocationsDeps {
    dynamo: DocumentSender;
    /** Optional so tests that do not care about notifications need no fake; the handler passes the real one. */
    notifier?: Notifier;
    geocoder: Geocoder;
    tables: TableNames;
    now?: () => Date;
    newId?: () => string;
}

/** The `LocationResult` custom type of the schema. Expected refusals come back in `error`, never as an exception. */
/** What `lookupAddress` answers: the street and city of a postcode + house number, or why it could not. */
export interface AddressResult {
    postcode?: string;
    houseNumber?: number;
    houseLetter?: string;
    houseNumberAddition?: string;
    street?: string;
    city?: string;
    error?: string;
    retryAfter?: number;
}

export interface LocationResult {
    kind?: 'approved' | 'pending' | 'flagged';
    id?: string;
    error?: string;
    retryAfter?: number;
}

type Item = Record<string, any>;
type RejectReason = typeof REJECT_REASONS[number];

// ── input helpers ────────────────────────────────────────────────────────────────────────────────────────────────

/** `1012 js` -> `1012JS`; undefined when it is not a Dutch postcode shape. */
export function normalisePostcode(value: unknown): string | undefined {
    if (typeof value !== 'string' || !POSTCODE_PATTERN.test(value.trim())) return undefined;
    return value.trim().replace(/\s/g, '').toUpperCase();
}

/**
 * The single free-text `addition` of the UI: `a` -> letter A; `2` / `bis` -> addition; `a-2` / `a 2` / `a2` -> both.
 * Returns undefined for an invalid addition (too long, odd characters). Empty input is a valid "no addition".
 */
export function parseAddition(value: unknown): { houseLetter?: string; houseNumberAddition?: string } | undefined {
    if (value === undefined || value === null) return {};
    if (typeof value !== 'string') return undefined;
    const text = value.trim().replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
    if (!text) return {};
    if (!ADDITION_PATTERN.test(text)) return undefined;

    // A single letter, optionally followed by a separator or a digit and the rest: `bis` is NOT letter b + "is".
    const match = /^([A-Za-z])(?:-([A-Za-z0-9-]+)|(\d[A-Za-z0-9-]*))?$/.exec(text);
    if (match) {
        const rest = match[2] ?? match[3];
        return {houseLetter: match[1].toUpperCase(), ...(rest ? {houseNumberAddition: rest} : {})};
    }
    return {houseNumberAddition: text};
}

export function formatHouseNumber(item: { houseNumber: number; houseLetter?: string | null; houseNumberAddition?: string | null }): string {
    return `${item.houseNumber}${item.houseLetter ?? ''}${item.houseNumberAddition ? `-${item.houseNumberAddition}` : ''}`;
}

/** "Dam 1, Amsterdam": what the audit row shows. */
export function describeAddress(item: Item): string {
    return `${item.street} ${formatHouseNumber(item as any)}, ${item.city}`;
}

/** Same store + postcode + number + letter + addition is the same branch. */
export function addressKey(item: Item): string {
    return [
        String(item.postcode ?? '').toUpperCase(),
        item.houseNumber,
        String(item.houseLetter ?? '').toUpperCase(),
        String(item.houseNumberAddition ?? '').toLowerCase(),
    ].join('|');
}

function cleanText(value: unknown, max: number): string | undefined | null {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (text.length > max) return null;
    return text || undefined;
}

function isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

function isStaff(caller: Caller): boolean {
    return caller.groups.some(group => MODERATOR_GROUPS.includes(group));
}

function requireUser(identity: unknown): Caller & { sub: string } {
    const caller = callerOf(identity);
    if (!caller.sub) throw new ForbiddenError('Unauthorized', {reason: 'not_signed_in'});
    return caller as Caller & { sub: string };
}

function requireStaff(identity: unknown, targetId?: unknown): Caller & { sub: string } {
    const caller = requireUser(identity);
    if (!isStaff(caller)) {
        throw new ForbiddenError('Unauthorized', {reason: 'not_moderator', ...(isId(targetId) ? {targetId} : {})});
    }
    return caller;
}

// ── the core ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function createStoreLocations(deps: LocationsDeps) {
    const {geocoder, tables} = deps;
    const dynamo = createDynamo(deps.dynamo);
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;
    const notifier: Notifier = deps.notifier ?? {notify: async () => {}, markHandled: async () => {}};

    // -- audit ----------------------------------------------------------------------------------------------------

    function auditRow(caller: Caller, storeId: string, action: 'create' | 'update' | 'delete', location: Item, extra: {
        reason?: string;
        targetUserId?: string;
        newValue?: string;
    } = {}): TransactStep {
        const timestamp = now().toISOString();
        return insertStep(tables.audit, {
            id: newId(),
            actorId: caller.sub,
            actorName: caller.name,
            entityType: 'Store',
            entityId: storeId,
            field: 'location',
            action,
            newValue: extra.newValue ?? describeAddress(location),
            targetUserId: extra.targetUserId,
            reason: extra.reason,
            createdAt: timestamp,
            updatedAt: timestamp,
            __typename: 'AuditLog',
        });
    }

    // -- who owns a store -----------------------------------------------------------------------------------------

    /**
     * A store is "owned" by the caller when the live Store row's `owner` is their sub, or the Draft row of that store
     * has it (a never-published store only exists as a Draft). `exists` is false for an unknown or deleted store.
     */
    async function storeContext(storeId: string, sub: string | undefined) {
        const [store, draft] = await Promise.all([
            dynamo.get(tables.store, {id: storeId}),
            dynamo.get(tables.draft, {entityType: 'Store', entityId: storeId}),
        ]);
        const live = store && !store.deletedAt ? store : undefined;
        return {
            store,
            draft,
            live,
            known: Boolean(store || draft),
            exists: Boolean(live || draft),
            owned: Boolean(sub) && (store?.owner === sub || draft?.owner === sub),
        };
    }

    // -- flags ----------------------------------------------------------------------------------------------------

    /**
     * Resolves the open flags that match, tells each reporter what became of their report, and stamps the staff alerts of
     * those flags as handled. Notifying never fails the action (the notifier reports its own failures).
     */
    async function resolveOpenFlags(where: Item, caller: Caller & { sub: string }, outcome: 'dismissed' | 'removed') {
        const open = await dynamo.scan(tables.flag, {where: {...where, status: 'open'}});
        const timestamp = now().toISOString();
        await Promise.all(open.map(flag => dynamo.update(tables.flag, {id: flag.id}, {
            set: {status: 'resolved', resolvedBy: caller.sub, updatedAt: timestamp},
            condition: ID_EXISTS,
        })));
        await Promise.all(open.flatMap(flag => [
            flag.owner ? notifier.notify({
                module: 'Store', type: 'reportHandled', to: flag.owner, actor: caller.sub,
                target: {kind: 'store', id: flag.storeId}, params: {outcome},
            }) : Promise.resolve(),
            notifier.markHandled({
                module: 'Store', target: {kind: 'locationFlag', id: flag.id}, by: {id: caller.sub, name: caller.name},
            }),
        ]));
    }

    /** Soft-deletes a Location, audits it, and resolves its open flags. Safe to repeat: a retry still heals the flags. */
    async function softDeleteLocation(caller: Caller & { sub: string }, location: Item, reason?: string) {
        if (!location.deletedAt) {
            await dynamo.transactWrite([
                patchStep(tables.location, location.id, {deletedAt: now().toISOString(), updatedAt: now().toISOString()}),
                auditRow(caller, location.storeId, 'delete', location, {reason}),
            ]);
        }
        await resolveOpenFlags({locationId: location.id}, caller, 'removed');
    }

    // -- addLocation ----------------------------------------------------------------------------------------------

    /** Counts this call in the caller's hourly window; returns the seconds to wait when the budget is used up. */
    async function hourlyRetryAfter(sub: string, kind = 'addLocation', limit = MAX_ADDS_PER_HOUR): Promise<number | undefined> {
        const seconds = Math.floor(now().getTime() / 1000);
        const window = Math.floor(seconds / HOUR_SECONDS);
        try {
            const counter = await dynamo.update(tables.rateLimit, {pk: `${kind}#${sub}#${window}`}, {
                add: {count: 1},
                set: {expiresAt: (window + 2) * HOUR_SECONDS},
                returnValues: 'UPDATED_NEW',
            });
            const count = Number(counter?.count ?? 0);
            return count > limit ? (window + 1) * HOUR_SECONDS - seconds : undefined;
        }
        catch (error) {
            // Fail open, like search: a broken counter must not stop owners from adding their shops. Never silent.
            reportError(error, {handler: 'storeLocations', stage: 'rate-limit-counter'});
            return undefined;
        }
    }

    /**
     * The address a postcode + house number belongs to, shown while the person types so a typo is seen before anything is
     * saved. Reads PDOK only, writes nothing; signed-in callers, with an hourly budget of its own.
     */
    async function lookupAddress(identity: unknown, args: Item): Promise<AddressResult> {
        const caller = requireUser(identity);

        const postcode = normalisePostcode(args?.postcode);
        const houseNumber = args?.houseNumber;
        const addition = parseAddition(args?.addition);
        if (!postcode) return {error: 'INVALID_POSTCODE'};
        if (typeof houseNumber !== 'number' || !Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > 99999) {
            return {error: 'INVALID_HOUSE_NUMBER'};
        }
        if (!addition) return {error: 'INVALID_ADDITION'};

        const retryAfter = await hourlyRetryAfter(caller.sub, 'lookupAddress', MAX_LOOKUPS_PER_HOUR);
        if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter};

        try {
            const result = await geocoder.lookup({postcode, houseNumber, ...addition});
            if (!result.found) return {error: 'ADDRESS_NOT_FOUND'};
            const {address} = result;
            return {
                postcode: address.postcode, houseNumber: address.houseNumber, houseLetter: address.houseLetter,
                houseNumberAddition: address.houseNumberAddition, street: address.street, city: address.city,
            };
        }
        catch (error) {
            reportError(error, {handler: 'storeLocations', stage: 'lookup'});
            return {error: 'LOOKUP_FAILED'};
        }
    }

    async function addLocation(identity: unknown, args: Item): Promise<LocationResult> {
        const caller = requireUser(identity);

        const storeId = args?.storeId;
        const postcode = normalisePostcode(args?.postcode);
        const houseNumber = args?.houseNumber;
        const addition = parseAddition(args?.addition);
        const label = cleanText(args?.label, MAX_LABEL_LENGTH);
        if (!isId(storeId) || label === null) return {error: 'INVALID_INPUT'};
        if (!postcode) return {error: 'INVALID_POSTCODE'};
        if (typeof houseNumber !== 'number' || !Number.isInteger(houseNumber) || houseNumber < 1 || houseNumber > 99999) {
            return {error: 'INVALID_HOUSE_NUMBER'};
        }
        if (!addition) return {error: 'INVALID_ADDITION'};
        const query: AddressQuery = {postcode, houseNumber, ...addition};

        const context = await storeContext(storeId, caller.sub);
        const direct = context.owned || isStaff(caller);
        // Anyone may suggest, but only for a store that is public; the owner and staff may also add to a draft.
        if (!context.exists || (!direct && (!context.live || context.live.published === false))) return {error: 'STORE_NOT_FOUND'};

        const retryAfter = await hourlyRetryAfter(caller.sub);
        if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter};
        if (!direct) {
            const pending = await dynamo.scan(tables.suggestion, {where: {owner: caller.sub, status: 'pending'}});
            if (pending.length >= MAX_PENDING_SUGGESTIONS) return {error: 'RATE_LIMITED', retryAfter: HOUR_SECONDS};
        }

        const [locations, suggestions] = await Promise.all([
            dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId: storeId}}),
            dynamo.query(tables.suggestion, {index: SUGGESTION_STORE_INDEX, key: {storeId: storeId}}),
        ]);
        const own = suggestions.filter(row => row.owner === caller.sub);
        const taken = new Set([
            ...locations.filter(row => !row.deletedAt).map(addressKey),
            ...own.filter(row => row.status === 'pending').map(addressKey),
        ]);
        if (taken.has(addressKey(query))) return {error: 'DUPLICATE'};

        let address: Address;
        try {
            const result = await geocoder.lookup(query);
            if (!result.found) return {error: 'ADDRESS_NOT_FOUND'};
            address = result.address;
        }
        catch (error) {
            reportError(error, {handler: 'storeLocations', stage: 'geocode'});
            return {error: 'LOOKUP_FAILED'};
        }
        if (taken.has(addressKey(address))) return {error: 'DUPLICATE'};

        const id = newId();
        const timestamp = now().toISOString();
        const fields = {
            storeId,
            postcode: address.postcode,
            houseNumber: address.houseNumber,
            houseLetter: address.houseLetter,
            houseNumberAddition: address.houseNumberAddition,
            street: address.street,
            city: address.city,
            label,
            lat: address.lat,
            lng: address.lng,
        };
        // A rejected earlier suggestion of the same address is replaced by the new one.
        const replaced = own.filter(row => row.status === 'rejected' && addressKey(row) === addressKey(address));
        const removeReplaced = replaced.map(row => removeStep(tables.suggestion, row.id));

        if (direct) {
            const location = {
                id, ...fields, suggestedBy: caller.sub, approvedBy: caller.sub,
                createdAt: timestamp, updatedAt: timestamp, __typename: 'Location',
            };
            await dynamo.transactWrite([insertStep(tables.location, location), auditRow(caller, storeId, 'create', location), ...removeReplaced]);
            return {kind: 'approved', id};
        }

        const suggestion = {
            id, ...fields, status: 'pending', owner: caller.sub,
            createdAt: timestamp, updatedAt: timestamp, __typename: 'LocationSuggestion',
        };
        await dynamo.transactWrite([insertStep(tables.suggestion, suggestion), ...removeReplaced]);
        await notifier.notify({
            module: 'Store', type: 'suggestionFiled', actor: caller.sub, target: {kind: 'locationSuggestion', id}, params: {},
        });
        return {kind: 'pending', id};
    }

    // -- reviewLocation -------------------------------------------------------------------------------------------

    /** approve: ONE transaction (put Location, delete suggestion, audit). reject: needs a reason, the row is kept. */
    async function reviewLocation(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireStaff(identity, args?.id);
        if (!isId(args?.id)) throw new Error('Invalid id');
        if (args.decision !== 'approve' && args.decision !== 'reject') throw new Error('Invalid decision');
        const reason = args.reason as RejectReason | undefined;
        if (args.decision === 'reject' && !REJECT_REASONS.includes(reason as RejectReason)) throw new Error('A reject reason is required');
        const note = cleanText(args.note, MAX_NOTE_LENGTH);
        if (note === null) throw new Error('Note is too long');

        const suggestion = await dynamo.get(tables.suggestion, {id: args.id});
        if (!suggestion) return false;
        const timestamp = now().toISOString();

        if (args.decision === 'approve') {
            const locations = await dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId: suggestion.storeId}});
            // Already a live branch with this address: nothing to approve (reject the suggestion as a duplicate instead).
            if (locations.some(row => !row.deletedAt && addressKey(row) === addressKey(suggestion))) return false;

            const location = {
                id: newId(),
                storeId: suggestion.storeId,
                postcode: suggestion.postcode,
                houseNumber: suggestion.houseNumber,
                houseLetter: suggestion.houseLetter,
                houseNumberAddition: suggestion.houseNumberAddition,
                street: suggestion.street,
                city: suggestion.city,
                label: suggestion.label,
                lat: suggestion.lat,
                lng: suggestion.lng,
                suggestedBy: suggestion.owner,
                approvedBy: caller.sub,
                createdAt: timestamp,
                updatedAt: timestamp,
                __typename: 'Location',
            };
            await dynamo.transactWrite([
                insertStep(tables.location, location),
                deleteStep(tables.suggestion, {id: suggestion.id}, {condition: ID_EXISTS}),
                auditRow(caller, suggestion.storeId, 'create', location, {targetUserId: suggestion.owner}),
            ]);
            await tellSuggester(caller, suggestion, 'approved');
            return true;
        }

        await dynamo.transactWrite([
            patchStep(tables.suggestion, suggestion.id, {
                status: 'rejected', rejectReason: reason, reviewedBy: caller.sub, updatedAt: timestamp,
                ...(note ? {rejectNote: note} : {}),
            }, note ? [] : ['rejectNote']),
            auditRow(caller, suggestion.storeId, 'update', suggestion, {
                targetUserId: suggestion.owner,
                reason: note ? `${reason}: ${note}` : reason,
            }),
        ]);
        await tellSuggester(caller, suggestion, 'rejected', reason);
        return true;
    }

    /** The suggester hears the decision; every staff alert of the suggestion shows who handled it. */
    async function tellSuggester(caller: Caller & { sub: string }, suggestion: Item, decision: 'approved' | 'rejected', reason?: string) {
        await Promise.all([
            suggestion.owner ? notifier.notify({
                module: 'Store', type: 'suggestionDecided', to: suggestion.owner, actor: caller.sub,
                target: {kind: 'store', id: suggestion.storeId}, params: {decision, ...(reason ? {reason} : {})},
            }) : Promise.resolve(),
            notifier.markHandled({
                module: 'Store', target: {kind: 'locationSuggestion', id: suggestion.id}, by: {id: caller.sub, name: caller.name},
            }),
        ]);
    }

    // -- removeLocation / removeSuggestion ------------------------------------------------------------------------

    async function removeLocation(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireUser(identity);
        if (!isId(args?.id)) throw new Error('Invalid id');
        const reason = cleanText(args.reason, MAX_REASON_LENGTH);
        if (reason === null) throw new Error('Reason is too long');

        const location = await dynamo.get(tables.location, {id: args.id});
        if (!location) return false;
        if (!isStaff(caller) && !(await storeContext(location.storeId, caller.sub)).owned) {
            throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: args.id});
        }
        await softDeleteLocation(caller, location, reason);
        return true;
    }

    /** The suggester deletes their own suggestion (pending or rejected); staff may delete any. */
    async function removeSuggestion(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireUser(identity);
        if (!isId(args?.id)) throw new Error('Invalid id');

        const suggestion = await dynamo.get(tables.suggestion, {id: args.id});
        if (!suggestion) return false;
        const own = suggestion.owner === caller.sub;
        if (!own && !isStaff(caller)) throw new ForbiddenError('Unauthorized', {reason: 'not_suggester_or_moderator', targetId: args.id});

        await dynamo.transactWrite(own
            ? [removeStep(tables.suggestion, suggestion.id)]
            : [removeStep(tables.suggestion, suggestion.id), auditRow(caller, suggestion.storeId, 'delete', suggestion, {targetUserId: suggestion.owner})]);
        return true;
    }

    // -- flags ----------------------------------------------------------------------------------------------------

    async function flagLocation(identity: unknown, args: Item): Promise<LocationResult> {
        const caller = requireUser(identity);
        if (!isId(args?.locationId) || !FLAG_REASONS.includes(args.reason)) return {error: 'INVALID_INPUT'};
        const note = cleanText(args.note, MAX_NOTE_LENGTH);
        if (note === null) return {error: 'INVALID_INPUT'};

        const location = await dynamo.get(tables.location, {id: args.locationId});
        if (!location || location.deletedAt) return {error: 'LOCATION_NOT_FOUND'};

        // One open flag per (user, location): the id is the pair, so two parallel calls cannot both succeed. A
        // resolved flag may be replaced by a new one.
        const id = `${location.id}_${caller.sub}`;
        const timestamp = now().toISOString();
        const flag = {
            id, locationId: location.id, storeId: location.storeId, reason: args.reason, note,
            status: 'open', owner: caller.sub, createdAt: timestamp, updatedAt: timestamp, __typename: 'LocationFlag',
        };
        try {
            await dynamo.put(tables.flag, flag, {condition: {
                expression: 'attribute_not_exists(id) OR #status = :resolved',
                names: {'#status': 'status'},
                values: {':resolved': 'resolved'},
            }});
        }
        catch (error) {
            if (isConditionFailed(error)) return {error: 'DUPLICATE'};
            throw error;
        }
        await notifier.notify({
            module: 'Store', type: 'reportFiled', actor: caller.sub, target: {kind: 'locationFlag', id}, params: {reason: args.reason},
        });
        return {kind: 'flagged', id};
    }

    async function resolveFlag(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireStaff(identity, args?.id);
        if (!isId(args?.id)) throw new Error('Invalid id');
        if (args.outcome !== 'dismissed' && args.outcome !== 'removed') throw new Error('Invalid outcome');

        const flag = await dynamo.get(tables.flag, {id: args.id});
        if (!flag) return false;
        if (flag.status === 'resolved') return true;

        if (args.outcome === 'removed') {
            const location = await dynamo.get(tables.location, {id: flag.locationId});
            if (location) await softDeleteLocation(caller, location, `flag: ${flag.reason}`);
        }
        // Removing the location resolved every open flag of it; this makes sure the one at hand is, in both outcomes.
        await resolveOpenFlags({id: flag.id}, caller, args.outcome);
        return true;
    }

    // -- removeStoreLocations -------------------------------------------------------------------------------------

    /**
     * Deletes every Location, suggestion and flag of a store (the frontend calls it after deleting the store or
     * discarding a never-published draft). By then the Store and Draft rows are usually gone, so ownership can no longer
     * be read from them: when neither exists, the caller must be staff or the one who added a branch or suggestion of
     * that store (or there is nothing left to delete). Idempotent.
     */
    async function removeStoreLocations(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireUser(identity);
        if (!isId(args?.storeId)) throw new Error('Invalid id');
        const storeId = args.storeId;

        const [context, locations, suggestions] = await Promise.all([
            storeContext(storeId, caller.sub),
            dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId: storeId}}),
            dynamo.query(tables.suggestion, {index: SUGGESTION_STORE_INDEX, key: {storeId: storeId}}),
        ]);
        const allowed = isStaff(caller)
            || (context.known ? context.owned : !locations.length && !suggestions.length
                || locations.some(row => row.approvedBy === caller.sub)
                || suggestions.some(row => row.owner === caller.sub));
        if (!allowed) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});

        const flags = await dynamo.scan(tables.flag, {where: {storeId}});
        const rows: Array<[string, Item]> = [
            ...locations.map(row => [tables.location, row] as [string, Item]),
            ...suggestions.map(row => [tables.suggestion, row] as [string, Item]),
            ...flags.map(row => [tables.flag, row] as [string, Item]),
        ];
        for (let i = 0; i < rows.length; i += 25) {
            await dynamo.transactWrite(rows.slice(i, i + 25).map(([table, row]) => removeStep(table, row.id)));
        }
        if (locations.length) {
            await dynamo.transactWrite([auditRow(caller, storeId, 'delete', locations[0], {
                reason: 'store_removed',
                newValue: locations.map(describeAddress).join('; ').slice(0, 1000),
            })]);
        }
        return true;
    }

    return {lookupAddress, addLocation, reviewLocation, removeLocation, removeSuggestion, flagLocation, resolveFlag, removeStoreLocations};
}

export type StoreLocations = ReturnType<typeof createStoreLocations>;
