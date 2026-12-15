import {randomUUID} from 'crypto';
import {createDynamo, insertStep, patchStep, removeStep} from '#shared/dynamo';
import type {DocumentSender, TransactStep} from '#shared/dynamo';
import {callerOf} from '#shared/caller';
import type {Caller} from '#shared/caller';
import {ForbiddenError} from '#shared/forbidden';
import {ownsEntity} from '#shared/ownership';
import {reportError} from '#shared/sentry';
import {addressKey, describeAddress, LOCATION_STORE_INDEX, parseAddition, parseHouseNumber, normalisePostcode} from '#modules/stores/address';
import type {Address, AddressQuery, GeocodeResult, Geocoder} from '#modules/stores/address';

/**
 * Pure core of the store-locations Lambda (spec: brainstorms/2026-12-04-store-locations-spec.md, superseded: suggested
 * branches and reports on a branch are generic `Suggestion`s and `Report`s now, see the Store adapter of the feedback
 * Lambda). What is left here is what an owner or a moderator does DIRECTLY: look an address up, add a branch, remove one.
 * All logic lives here; DynamoDB, the geocoder, the clock and the table names are injected so tests run without AWS.
 * Who owns a store is decided HERE from the stored rows and the caller's Cognito identity, never from arguments.
 */

export const MODERATOR_GROUPS = ['Admin', 'Moderator'];
export const MAX_ADDS_PER_HOUR = 30;
export const MAX_LOOKUPS_PER_HOUR = 240;
export const MAX_LABEL_LENGTH = 60;
export const MAX_REASON_LENGTH = 500;

export {LOCATION_STORE_INDEX};
export {addressKey, describeAddress, normalisePostcode, parseAddition};
export type {Address, AddressQuery, GeocodeResult, Geocoder};

const HOUR_SECONDS = 3600;

export interface TableNames {
    location: string;
    store: string;
    draft: string;
    audit: string;
    /** Plain CDK table (`pk` string, TTL on `expiresAt`): the per-user hourly addLocation counter. */
    rateLimit: string;
}

export interface LocationsDeps {
    dynamo: DocumentSender;
    geocoder: Geocoder;
    tables: TableNames;
    now?: () => Date;
    newId?: () => string;
}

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

/** The `LocationResult` custom type of the schema. Expected refusals come back in `error`, never as an exception. */
export interface LocationResult {
    id?: string;
    error?: string;
    retryAfter?: number;
}

type Item = Record<string, any>;

// ── input helpers ────────────────────────────────────────────────────────────────────────────────────────────────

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

// ── the core ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function createStoreLocations(deps: LocationsDeps) {
    const {geocoder, tables} = deps;
    const dynamo = createDynamo(deps.dynamo);
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? randomUUID;

    // -- audit ----------------------------------------------------------------------------------------------------

    function auditRow(caller: Caller, storeId: string, action: 'create' | 'update' | 'delete', location: Item, extra: {
        reason?: string;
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
            reason: extra.reason,
            createdAt: timestamp,
            updatedAt: timestamp,
            __typename: 'AuditLog',
        });
    }

    // -- who owns a store -----------------------------------------------------------------------------------------

    /**
     * A store is "owned" by the caller when the live Store row's `owner` is their sub; only a never-published store is
     * owned through its Draft (see `ownsEntity`). `exists` is false for an unknown or deleted store.
     */
    async function storeContext(storeId: string, sub: string | undefined) {
        const [store, draftRow] = await Promise.all([
            dynamo.get(tables.store, {id: storeId}),
            dynamo.get(tables.draft, {entityType: 'Store', entityId: storeId}),
        ]);
        // A soft-deleted draft counts as absent.
        const draft = draftRow && !draftRow.deletedAt ? draftRow : undefined;
        const live = store && !store.deletedAt ? store : undefined;
        return {
            store,
            draft,
            live,
            known: Boolean(store || draft),
            exists: Boolean(live || draft),
            owned: ownsEntity(sub, store, draft),
        };
    }

    // -- rate limit -----------------------------------------------------------------------------------------------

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

    // -- lookupAddress --------------------------------------------------------------------------------------------

    /**
     * The address a postcode + house number belongs to, shown while the person types so a typo is seen before anything is
     * saved. Reads PDOK only, writes nothing; signed-in callers, with an hourly budget of its own.
     */
    async function lookupAddress(identity: unknown, args: Item): Promise<AddressResult> {
        const caller = requireUser(identity);

        const postcode = normalisePostcode(args?.postcode);
        const houseNumber = parseHouseNumber(args?.houseNumber);
        const addition = parseAddition(args?.addition);
        if (!postcode) return {error: 'INVALID_POSTCODE'};
        if (houseNumber === undefined) return {error: 'INVALID_HOUSE_NUMBER'};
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

    // -- addLocation ----------------------------------------------------------------------------------------------

    /**
     * The owner of a store, or a moderator, adds a branch directly. Anybody else suggests one through `suggestEdit` (the
     * generic feedback engine, field `locations`): a caller who is neither is refused here.
     */
    async function addLocation(identity: unknown, args: Item): Promise<LocationResult> {
        const caller = requireUser(identity);

        const storeId = args?.storeId;
        const postcode = normalisePostcode(args?.postcode);
        const houseNumber = parseHouseNumber(args?.houseNumber);
        const addition = parseAddition(args?.addition);
        const label = cleanText(args?.label, MAX_LABEL_LENGTH);
        if (!isId(storeId) || label === null) return {error: 'INVALID_INPUT'};
        if (!postcode) return {error: 'INVALID_POSTCODE'};
        if (houseNumber === undefined) return {error: 'INVALID_HOUSE_NUMBER'};
        if (!addition) return {error: 'INVALID_ADDITION'};
        const query: AddressQuery = {postcode, houseNumber, ...addition};

        const context = await storeContext(storeId, caller.sub);
        if (!context.owned && !isStaff(caller)) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});
        if (!context.exists) return {error: 'STORE_NOT_FOUND'};

        const retryAfter = await hourlyRetryAfter(caller.sub);
        if (retryAfter !== undefined) return {error: 'RATE_LIMITED', retryAfter};

        const locations = await dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId}});
        const taken = new Set(locations.filter(row => !row.deletedAt).map(addressKey));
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
        const location = {
            id,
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
            suggestedBy: caller.sub,
            approvedBy: caller.sub,
            createdAt: timestamp,
            updatedAt: timestamp,
            __typename: 'Location',
        };
        await dynamo.transactWrite([insertStep(tables.location, location), auditRow(caller, storeId, 'create', location)]);
        return {id};
    }

    // -- removeLocation -------------------------------------------------------------------------------------------

    /** Soft-deletes a branch (the owner or a moderator): `deletedAt`, with its audit row. Safe to repeat. */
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
        if (!location.deletedAt) {
            const timestamp = now().toISOString();
            await dynamo.transactWrite([
                patchStep(tables.location, location.id, {deletedAt: timestamp, updatedAt: timestamp}),
                auditRow(caller, location.storeId, 'delete', location, {reason}),
            ]);
        }
        return true;
    }

    // -- removeStoreLocations -------------------------------------------------------------------------------------

    /**
     * Deletes every Location of a store (the frontend calls it after deleting the store or discarding a never-published
     * draft). By then the Store and Draft rows are usually gone, so ownership can no longer be read from them: when neither
     * exists, the caller must be staff or the one who added a branch of that store (or there is nothing left to delete).
     * Idempotent.
     */
    async function removeStoreLocations(identity: unknown, args: Item): Promise<boolean> {
        const caller = requireUser(identity);
        if (!isId(args?.storeId)) throw new Error('Invalid id');
        const storeId = args.storeId;

        const [context, locations] = await Promise.all([
            storeContext(storeId, caller.sub),
            dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId}}),
        ]);
        const allowed = isStaff(caller)
            || (context.known ? context.owned : !locations.length || locations.some(row => row.approvedBy === caller.sub));
        if (!allowed) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});

        for (let i = 0; i < locations.length; i += 25) {
            await dynamo.transactWrite(locations.slice(i, i + 25).map(row => removeStep(tables.location, row.id)));
        }
        if (locations.length) {
            await dynamo.transactWrite([auditRow(caller, storeId, 'delete', locations[0], {
                reason: 'store_removed',
                newValue: locations.map(describeAddress).join('; ').slice(0, 1000),
            })]);
        }
        return true;
    }

    return {lookupAddress, addLocation, removeLocation, removeStoreLocations};
}

export type StoreLocations = ReturnType<typeof createStoreLocations>;
