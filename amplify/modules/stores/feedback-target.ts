import {ID_EXISTS, insertStep, patchStep, updateStep} from '#shared/dynamo';
import type {TransactStep} from '#shared/dynamo';
import {ForbiddenError} from '#shared/forbidden';
import {ownsEntity} from '#shared/ownership';
import {reportError} from '#shared/sentry';
import {cleanSuggestionValue, isOneOf, MAX_NOTE_LENGTH, readSuggestionValue, sameSuggestionValue} from '#frontend/modules/feedback/core';
import type {SuggestionValue} from '#frontend/modules/feedback/core';
import {
    BRANCH_ACTIONS,
    BRANCH_ACTIONS_FOR,
    BRANCH_REPORT_REASONS,
    FIELD_SPECS,
    isBranchReason,
    REPORT_REASONS,
    SCREENSHOT_REMOVE_REASONS,
    STORE_UNPUBLISH_REASONS,
    SUGGESTIBLE_FIELDS,
} from '#frontend/modules/stores/storeOptions';
import type {SuggestibleField, UnpublishReason} from '#frontend/modules/stores/storeOptions';
import {parseBranchAddress} from '#frontend/modules/stores/utils/branchAddress';
import {normalizeStoreUrl, storeUrlProblem} from '#frontend/modules/stores/utils/storeUrl';
import {addressKey, describeAddress, LOCATION_STORE_INDEX, parseAddressInput} from './address';
import type {Address, Geocoder} from './address';
import {cleanText, isId, isStaff, parseJson, requireUser} from '#modules/feedback/functions/feedback/src/helpers';
import type {
    AdapterEnv, AdapterFactory, Effects, FeedbackResult, FeedbackTargetAdapter, Item, ReportConfirmation, SuggestionApplication, TargetContext,
} from '#modules/feedback/functions/feedback/src/targets/adapter';

/** The Store adapter of the feedback Lambda: everything about a store that the generic core must not know. */

export interface StoreTables {
    store: string;
    draft: string;
    /** The branches (`Location`): a report can close or delete one, an accepted suggestion adds one. */
    location: string;
}

/** What happens to a store's website after its address changed: pictures are fetched again. Both are best effort. */
export interface WebsiteRefresh {
    /** The favicon of the page at `url`, when it has one. */
    fetchFavicon(url: string): Promise<string | undefined>;
    /** Starts taking a new screenshot (the old one stays until the new one is stored). */
    retakeScreenshot(storeId: string): Promise<void>;
    /** Deletes the screenshot file and purges it from the CDN (the flag on the store is written by the caller's own transaction). */
    purgeScreenshot(storeId: string): Promise<void>;
}

export interface StoreTargetConfig {
    tables: StoreTables;
    website?: WebsiteRefresh;
    /** Verifies a suggested branch address (PDOK). Without one a suggested branch cannot be verified (`UNAVAILABLE`). */
    geocoder?: Geocoder;
}

export const STORE_MODULE = 'Store';

export function createStoreTarget(config: StoreTargetConfig): AdapterFactory {
    return (env: AdapterEnv): FeedbackTargetAdapter => {
        const {dynamo, now, auditRow, tellOwner} = env;
        const {tables} = config;

        // -- who owns a store -------------------------------------------------------------------------------------

        /**
         * A store is "owned" by the caller when the live Store row's `owner` is their sub; only a never-published store
         * is owned through its Draft (see `ownsEntity`). `live` is undefined for an unknown or deleted store.
         */
        async function context(storeId: string, sub: string | undefined): Promise<TargetContext> {
            const [store, draftRow] = await Promise.all([
                dynamo.get(tables.store, {id: storeId}),
                dynamo.get(tables.draft, {entityType: 'Store', entityId: storeId}),
            ]);
            // A soft-deleted draft counts as absent.
            const draft = draftRow && !draftRow.deletedAt ? draftRow : undefined;
            return {
                live: store && !store.deletedAt ? store : undefined,
                known: Boolean(store || draft),
                owned: ownsEntity(sub, store, draft),
                data: {draft},
            };
        }

        const draftOf = (ctx: TargetContext): Item | undefined => (ctx.data as { draft?: Item } | undefined)?.draft;

        async function loadLive(storeId: string): Promise<Item | undefined> {
            const store = await dynamo.get(tables.store, {id: storeId});
            return store && !store.deletedAt ? store : undefined;
        }

        // -- suggestions ------------------------------------------------------------------------------------------

        /** The value a suggestion proposes, cleaned and (for a website) normalised like the editor does it. */
        function cleanValue(field: string, raw: unknown): SuggestionValue | undefined {
            if (!isOneOf(SUGGESTIBLE_FIELDS, field)) return undefined;
            const cleaned = cleanSuggestionValue(FIELD_SPECS[field], parseJson(raw));
            if (field === 'locations') return typeof cleaned === 'string' && parseBranchAddress(cleaned) ? cleaned : undefined;
            if (field !== 'url' || typeof cleaned !== 'string') return cleaned;
            return storeUrlProblem(cleaned) ? undefined : normalizeStoreUrl(cleaned);
        }

        /**
         * What an accepted suggestion does to the owner's Draft (if there is one): a field the draft has not touched takes
         * the new value, so the next Publish does not undo it; a field the draft changed keeps its own value and is marked
         * in `conflictFields` so the editor can say so. Guarded by the draft's `updatedAt`: an autosave in between cancels
         * the decision, which the core then tries again on the fresh draft.
         */
        function draftPatch(draft: Item | undefined, field: SuggestibleField, value: SuggestionValue, liveBefore: SuggestionValue): TransactStep | undefined {
            if (!draft?.payload) return undefined;
            let payload: Item;
            try {
                payload = JSON.parse(draft.payload);
            } catch {
                return undefined;
            }
            const key = FIELD_SPECS[field].payloadKey;
            const untouched = sameSuggestionValue(payload[key], liveBefore);
            const timestamp = now().toISOString();
            const condition = draft.updatedAt
                ? {expression: '#seen = :seen', names: {'#seen': 'updatedAt'}, values: {':seen': draft.updatedAt}}
                : {expression: 'attribute_exists(entityType)'};
            let set: Item;
            if (untouched) {
                set = {payload: JSON.stringify({...payload, [key]: value}), updatedAt: timestamp};
            } else {
                const marked = new Set<string>((draft.conflictFields ?? []) as string[]);
                marked.add(key);
                set = {conflictFields: [...marked], updatedAt: timestamp};
            }
            return updateStep(tables.draft, {entityType: 'Store', entityId: draft.entityId}, {set, condition});
        }

        /**
         * A new website means new pictures: the favicon is read again (the old one stays when that fails) and a new screenshot
         * is started (the old one stays until it is stored). Best effort: a failure is reported, never blocks the reviewer.
         */
        async function refreshWebsite(storeId: string, url: string) {
            const website = config.website;
            if (!website) return;
            try {
                const favicon = await website.fetchFavicon(url);
                if (favicon) {
                    const timestamp = now().toISOString();
                    await dynamo.update(tables.store, {id: storeId}, {set: {faviconUrl: favicon, updatedAt: timestamp}, condition: ID_EXISTS});
                    const draft = await dynamo.get(tables.draft, {entityType: 'Store', entityId: storeId});
                    if (draft?.payload && !draft.deletedAt) {
                        const payload = JSON.parse(draft.payload);
                        // Only a draft that now holds the new address (it took the suggestion) takes the new icon with it.
                        if (payload.url === url) {
                            await dynamo.update(tables.draft, {entityType: 'Store', entityId: storeId}, {
                                set: {payload: JSON.stringify({...payload, faviconUrl: favicon}), updatedAt: timestamp},
                                condition: {expression: 'attribute_exists(entityType)'},
                            });
                        }
                    }
                }
            } catch (error) {
                reportError(error, {handler: 'feedback', stage: 'refresh-favicon'});
            }
            try {
                await website.retakeScreenshot(storeId);
            } catch (error) {
                reportError(error, {handler: 'feedback', stage: 'retake-screenshot'});
            }
        }

        /** The file and its CDN copy go after the decision is stored; a failure is reported and never blocks the reviewer. */
        async function purgeScreenshotFile(storeId: string) {
            try {
                await config.website?.purgeScreenshot(storeId);
            } catch (error) {
                reportError(error, {handler: 'feedback', stage: 'purge-screenshot', storeId});
            }
        }

        // -- branches ---------------------------------------------------------------------------------------------

        /** The branches of a store that were not deleted (closed ones included: they are still branches). */
        async function liveBranches(storeId: string): Promise<Item[]> {
            const rows = await dynamo.query(tables.location, {index: LOCATION_STORE_INDEX, key: {storeId}});
            return rows.filter(row => !row.deletedAt);
        }

        /** The part of a store a branch report is about: undefined when it was deleted or is another store's. */
        async function loadSubTarget(storeId: string, locationId: string): Promise<Item | undefined> {
            const row = await dynamo.get(tables.location, {id: locationId});
            return row && row.storeId === storeId && !row.deletedAt ? row : undefined;
        }

        /**
         * A suggested branch: what was typed is checked like the direct add checks it (PDOK finds exactly this address, no
         * live branch has it yet) and what is KEPT is the verified "Street 12a, City", with the address itself (street, city,
         * coordinates) as `prepared` for the moment a moderator accepts.
         */
        async function prepareSuggestion({field, value, targetId}: { field: string; value: SuggestionValue; targetId: string }) {
            if (field !== 'locations') return undefined;
            const input = parseBranchAddress(value);
            const query = input && parseAddressInput(input);
            if (!query) return {error: 'INVALID_INPUT' as const};
            if (!config.geocoder) return {error: 'UNAVAILABLE' as const};

            const taken = new Set((await liveBranches(targetId)).map(addressKey));
            if (taken.has(addressKey(query))) return {error: 'ALREADY_EXISTS' as const};
            let address: Address;
            try {
                const result = await config.geocoder.lookup(query);
                if (!result.found) return {error: 'UNVERIFIABLE' as const};
                address = result.address;
            } catch (error) {
                reportError(error, {handler: 'feedback', stage: 'geocode'});
                return {error: 'UNAVAILABLE' as const};
            }
            // The address PDOK resolved can differ from what was typed (`12 a` -> letter A): the same check on the real one.
            if (taken.has(addressKey(address))) return {error: 'ALREADY_EXISTS' as const};
            return {value: describeAddress(address), prepared: address};
        }

        /** The public Location records the staff member; the audit keeps the suggester. */
        async function addBranch({live, suggestion, caller, prepared, timestamp}: SuggestionApplication): Promise<Effects> {
            const address = prepared as Address;
            // A live branch with this address appeared meanwhile: accepted, nothing to add (like a value that is already there).
            if ((await liveBranches(live.id)).some(row => addressKey(row) === addressKey(address))) return {steps: []};
            const location = {
                id: env.newId(), storeId: live.id, postcode: address.postcode, houseNumber: address.houseNumber,
                houseLetter: address.houseLetter, houseNumberAddition: address.houseNumberAddition, street: address.street, city: address.city,
                lat: address.lat, lng: address.lng, suggestedBy: caller.sub, approvedBy: caller.sub,
                createdAt: timestamp, updatedAt: timestamp, __typename: 'Location',
            };
            return {steps: [insertStep(tables.location, location)]};
        }

        function applySuggestion(application: SuggestionApplication): Effects | Promise<Effects> {
            if (application.field === 'locations') return addBranch(application);
            const {live, context: ctx, field, value, before, timestamp, caller} = application;
            const attribute = FIELD_SPECS[field as SuggestibleField].attribute;
            const clears = value === null;
            const set: Item = {updatedAt: timestamp, lastModifiedBy: caller.sub, ...(clears ? {} : {[attribute]: value})};
            const remove: string[] = clears ? [attribute] : [];
            // A new website is a new chance: the "may be down" marker goes.
            if (field === 'url') remove.push('websiteDownAt');
            const steps: TransactStep[] = [patchStep(tables.store, live.id, set, remove)];
            const patch = draftPatch(draftOf(ctx), field as SuggestibleField, value, before);
            if (patch) steps.push(patch);
            return {steps, afterCommit: field === 'url' ? () => refreshWebsite(live.id, value as string) : undefined};
        }

        // -- taking a store offline / closing it ------------------------------------------------------------------

        /**
         * The store fields of an unpublish. A moderator's carries WHY (the owner's banner); an owner unpublishing their own
         * store carries none, and the fields of an earlier unpublish are cleared so no stale banner can come back.
         */
        function unpublishFields(withReason: UnpublishReason | undefined, note: string | undefined, duplicateOfStoreId: string | undefined) {
            const timestamp = now().toISOString();
            const set: Item = {published: false, updatedAt: timestamp};
            const remove: string[] = [];
            if (withReason) {
                set.unpublishedReason = withReason;
                set.unpublishedAt = timestamp;
            } else remove.push('unpublishedReason', 'unpublishedAt');
            if (withReason && note) set.unpublishedNote = note; else remove.push('unpublishedNote');
            if (withReason === 'duplicate' && duplicateOfStoreId) set.duplicateOfStoreId = duplicateOfStoreId; else remove.push('duplicateOfStoreId');
            return {set, remove};
        }

        /** The store is closed (it stays published): the state, its audit row. Telling the owner follows the commit. */
        function closeStoreSteps(caller: ReportConfirmation['caller'], live: Item, timestamp: string): TransactStep[] {
            return [
                patchStep(tables.store, live.id, {closedAt: timestamp, updatedAt: timestamp, lastModifiedBy: caller.sub}),
                auditRow(caller, live.id, {field: 'closedAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}),
            ];
        }

        /**
         * Confirming a branch report: `close_branch` keeps the branch and marks it closed (and closes the store when that was its
         * last open branch and it has no website: nothing left to buy from), `delete_branch` removes it (soft delete), no action
         * only records the decision. Everything in the one transaction of the decision.
         */
        async function onBranchReportConfirmed({report, caller, live, subTarget, action, timestamp}: ReportConfirmation): Promise<Effects> {
            if (!subTarget || !isOneOf(BRANCH_ACTIONS, action)) return {steps: []};
            const where = describeAddress(subTarget);
            const reason = `report: ${report.reason}`;
            if (action === 'delete_branch') {
                return {steps: [
                    patchStep(tables.location, subTarget.id, {deletedAt: timestamp, updatedAt: timestamp}),
                    auditRow(caller, live.id, {field: 'location', action: 'delete', newValue: where, reason}),
                ]};
            }
            const steps: TransactStep[] = [
                patchStep(tables.location, subTarget.id, {closedAt: timestamp, updatedAt: timestamp}),
                auditRow(caller, live.id, {field: 'location', newValue: `closed: ${where}`, reason}),
            ];
            const others = (await liveBranches(live.id)).filter(row => row.id !== subTarget.id && !row.closedAt);
            const closesStore = !others.length && !live.url && !live.closedAt;
            if (closesStore) steps.push(...closeStoreSteps(caller, live, timestamp));
            return {steps, afterCommit: closesStore ? () => tellOwner(live, caller, {type: 'storeClosed', target: {kind: 'store', id: live.id}}) : undefined};
        }

        function onReportConfirmed(confirmation: ReportConfirmation): Effects | Promise<Effects> {
            if (isBranchReason(confirmation.report.reason)) return onBranchReportConfirmed(confirmation);
            const {report, caller, live, context: ctx, note, action, timestamp} = confirmation;
            const reason = report.reason as string;
            const steps: TransactStep[] = [];
            let unpublishReason: UnpublishReason | undefined;
            let removedScreenshot = false;
            if (reason === 'screenshot') {
                // Staff pick why it goes (the same list as the store page's menu); "nothing" only records the decision.
                if (isOneOf(SCREENSHOT_REMOVE_REASONS, action) && live.screenshotKey) {
                    removedScreenshot = true;
                    steps.push(patchStep(
                        tables.store, live.id,
                        {screenshotRemovedAt: timestamp, screenshotRemovedReason: action, updatedAt: timestamp, lastModifiedBy: caller.sub},
                        ['screenshotKey', 'screenshotFailedAt'],
                    ));
                    steps.push(auditRow(caller, live.id, {field: 'screenshotRemovedAt', oldValue: null, newValue: timestamp, targetUserId: live.owner, reason: action}));
                }
            } else if (reason === 'closed') {
                steps.push(...closeStoreSteps(caller, live, timestamp));
            } else if (reason === 'website_dead') {
                steps.push(patchStep(tables.store, live.id, {websiteDownAt: timestamp, updatedAt: timestamp, lastModifiedBy: caller.sub}));
                steps.push(auditRow(caller, live.id, {field: 'websiteDownAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}));
            } else if (reason === 'duplicate' || reason === 'scam') {
                // The moderator may pick another reason than the report's; an owner confirming a report on their own store gives none.
                const picked: UnpublishReason = isOneOf(STORE_UNPUBLISH_REASONS, action) ? action : reason;
                unpublishReason = isStaff(caller) && !ctx.owned ? picked : undefined;
                const {set, remove} = unpublishFields(unpublishReason, note, picked === 'duplicate' ? report.relatedTargetId : undefined);
                steps.push(patchStep(tables.store, live.id, {...set, lastModifiedBy: caller.sub}, remove));
                steps.push(auditRow(caller, live.id, {
                    field: 'published', oldValue: live.published, newValue: false, targetUserId: live.owner, reason: unpublishReason ?? reason,
                }));
            }
            return {
                steps,
                afterCommit: () => Promise.all([
                    removedScreenshot ? purgeScreenshotFile(live.id) : undefined,
                    unpublishReason ? tellOwner(live, caller, {type: 'unpublished', target: {kind: 'store', id: live.id}, params: {reason: unpublishReason}}) : undefined,
                    reason === 'closed' ? tellOwner(live, caller, {type: 'storeClosed', target: {kind: 'store', id: live.id}}) : undefined,
                ]),
            };
        }

        // -- the store-only operations ----------------------------------------------------------------------------

        /** Takes a store offline with a reason (a moderator; the reason is required) or without one (its owner). */
        async function unpublishStore(identity: unknown, args: Item): Promise<FeedbackResult> {
            const caller = requireUser(identity);
            const storeId = args?.storeId;
            const note = cleanText(args?.note, MAX_NOTE_LENGTH);
            if (!isId(storeId) || note === null) return {error: 'INVALID_INPUT'};

            const ctx = await context(storeId, caller.sub);
            if (!isStaff(caller) && !ctx.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});
            if (!ctx.live) return {error: 'TARGET_NOT_FOUND'};
            if (ctx.live.published !== true) return {error: 'NO_CHANGE'};

            // A moderator acting on somebody else's store must say why; an owner (staff or not) acting on their own does not.
            const needsReason = isStaff(caller) && !ctx.owned;
            if (needsReason && !isOneOf(STORE_UNPUBLISH_REASONS, args.reason)) return {error: 'INVALID_INPUT'};
            const reason = needsReason ? args.reason as UnpublishReason : undefined;

            const {set, remove} = unpublishFields(reason, note, undefined);
            await dynamo.transactWrite([
                patchStep(tables.store, storeId, {...set, lastModifiedBy: caller.sub}, remove),
                auditRow(caller, storeId, {field: 'published', oldValue: true, newValue: false, targetUserId: ctx.live.owner, reason}),
            ]);
            if (reason) {
                await tellOwner(ctx.live, caller, {type: 'unpublished', target: {kind: 'store', id: storeId}, params: {reason}});
            }
            return {id: storeId};
        }

        async function reopenStore(identity: unknown, args: Item): Promise<FeedbackResult> {
            const caller = requireUser(identity);
            const storeId = args?.storeId;
            if (!isId(storeId)) return {error: 'INVALID_INPUT'};

            const ctx = await context(storeId, caller.sub);
            if (!isStaff(caller) && !ctx.owned) throw new ForbiddenError('Unauthorized', {reason: 'not_owner_or_moderator', targetId: storeId});
            if (!ctx.live) return {error: 'TARGET_NOT_FOUND'};
            if (!ctx.live.closedAt) return {error: 'NO_CHANGE'};

            await dynamo.transactWrite([
                patchStep(tables.store, storeId, {updatedAt: now().toISOString(), lastModifiedBy: caller.sub}, ['closedAt']),
                auditRow(caller, storeId, {field: 'closedAt', oldValue: ctx.live.closedAt, newValue: null, targetUserId: ctx.live.owner}),
            ]);
            await tellOwner(ctx.live, caller, {type: 'storeReopened', target: {kind: 'store', id: storeId}});
            return {id: storeId};
        }

        return {
            module: STORE_MODULE,
            targetKind: 'store',
            reasons: REPORT_REASONS,
            relatedReasons: ['duplicate'],
            subTargetReasons: BRANCH_REPORT_REASONS,
            suggestible: FIELD_SPECS,
            // The owner decides too, several reports on one store are normal (one per field that is wrong). An action needs
            // the store's row, but a plain confirmation of a report on a removed store only records the decision.
            staffOnly: true,
            onePerPerson: false,
            // A duplicate or a scam can be taken offline for a reason; a branch report closes or deletes the branch.
            confirmActions: [...STORE_UNPUBLISH_REASONS, ...BRANCH_ACTIONS, ...SCREENSHOT_REMOVE_REASONS],
            confirmActionsFor: reason => isBranchReason(reason) ? BRANCH_ACTIONS_FOR[reason] : reason === 'screenshot' ? SCREENSHOT_REMOVE_REASONS : STORE_UNPUBLISH_REASONS,
            confirmsWithoutTarget: true,
            loadLive,
            removed: live => !live,
            context,
            ownerOf: live => live.owner,
            mayFile: (live, {staff, owned}) => (staff || !owned) && (live.published === true || staff),
            relatedExists: async storeId => Boolean(await loadLive(storeId)),
            loadSubTarget,
            reportChangesNothing: (reason, live, subTarget) => (reason === 'closed' && Boolean(live.closedAt))
                || (reason === 'website_dead' && (Boolean(live.websiteDownAt) || !live.url))
                || (reason === 'branch_closed' && Boolean(subTarget?.closedAt))
                || (reason === 'screenshot' && !live.screenshotKey),
            cleanValue,
            prepareSuggestion,
            readValue: (field, live) => readSuggestionValue(FIELD_SPECS[field as SuggestibleField], live),
            onReportConfirmed,
            applySuggestion,
            operations: {unpublishStore, reopenStore},
        };
    };
}
