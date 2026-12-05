import {UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import type {TransactWriteItem} from '@aws-sdk/client-dynamodb';
import {marshall} from '@aws-sdk/util-dynamodb';
import {ForbiddenError} from '../../../shared/forbidden';
import {reportError} from '../../../shared/sentry';
import {cleanSuggestionValue, isOneOf, MAX_NOTE_LENGTH, readSuggestionValue, sameSuggestionValue} from '../../../../src/modules/feedback/core';
import type {SuggestionValue} from '../../../../src/modules/feedback/core';
import {
    FIELD_SPECS,
    REPORT_REASONS,
    STORE_UNPUBLISH_REASONS,
    SUGGESTIBLE_FIELDS,
} from '../../../../src/modules/stores/storeFeedback';
import type {SuggestibleField, UnpublishReason} from '../../../../src/modules/stores/storeFeedback';
import {normalizeStoreUrl, storeUrlProblem} from '../../../../src/modules/stores/utils/storeUrl';
import {cleanText, isId, isStaff, parseJson, requireUser} from '../helpers';
import type {
    AdapterEnv, AdapterFactory, Effects, FeedbackResult, FeedbackTargetAdapter, Item, ReportConfirmation, SuggestionApplication, TargetContext,
} from './adapter';

/** The Store adapter of the feedback Lambda: everything about a store that the generic core must not know. */

export interface StoreTables {
    store: string;
    draft: string;
}

/** What happens to a store's website after its address changed: pictures are fetched again. Both are best effort. */
export interface WebsiteRefresh {
    /** The favicon of the page at `url`, when it has one. */
    fetchFavicon(url: string): Promise<string | undefined>;
    /** Starts taking a new screenshot (the old one stays until the new one is stored). */
    retakeScreenshot(storeId: string): Promise<void>;
}

export interface StoreTargetConfig {
    tables: StoreTables;
    website?: WebsiteRefresh;
}

export const STORE_MODULE = 'Store';

export function createStoreTarget(config: StoreTargetConfig): AdapterFactory {
    return (env: AdapterEnv): FeedbackTargetAdapter => {
        const {kit, dynamo, now, auditRow, tellOwner} = env;
        const {tables} = config;

        // -- who owns a store -------------------------------------------------------------------------------------

        /**
         * A store is "owned" by the caller when the live Store row's `owner` is their sub, or the Draft row of that store
         * has it. `live` is undefined for an unknown or deleted store.
         */
        async function context(storeId: string, sub: string | undefined): Promise<TargetContext> {
            const [store, draft] = await Promise.all([
                kit.getItem(tables.store, {id: storeId}),
                kit.getItem(tables.draft, {entityType: 'Store', entityId: storeId}),
            ]);
            return {
                live: store && !store.deletedAt ? store : undefined,
                known: Boolean(store || draft),
                owned: Boolean(sub) && (store?.owner === sub || draft?.owner === sub),
                data: {draft},
            };
        }

        const draftOf = (ctx: TargetContext): Item | undefined => (ctx.data as { draft?: Item } | undefined)?.draft;

        async function loadLive(storeId: string): Promise<Item | undefined> {
            const store = await kit.getItem(tables.store, {id: storeId});
            return store && !store.deletedAt ? store : undefined;
        }

        // -- suggestions ------------------------------------------------------------------------------------------

        /** The value a suggestion proposes, cleaned and (for a website) normalised like the editor does it. */
        function cleanValue(field: string, raw: unknown): SuggestionValue | undefined {
            if (!isOneOf(SUGGESTIBLE_FIELDS, field)) return undefined;
            const cleaned = cleanSuggestionValue(FIELD_SPECS[field], parseJson(raw));
            if (field !== 'url' || typeof cleaned !== 'string') return cleaned;
            return storeUrlProblem(cleaned) ? undefined : normalizeStoreUrl(cleaned);
        }

        /**
         * What an accepted suggestion does to the owner's Draft (if there is one): a field the draft has not touched takes
         * the new value, so the next Publish does not undo it; a field the draft changed keeps its own value and is marked
         * in `conflictFields` so the editor can say so. Guarded by the draft's `updatedAt`: an autosave in between cancels
         * the decision, which the core then tries again on the fresh draft.
         */
        function draftPatch(draft: Item | undefined, field: SuggestibleField, value: SuggestionValue, liveBefore: SuggestionValue): TransactWriteItem | undefined {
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
            const condition = draft.updatedAt ? '#seen = :seen' : 'attribute_exists(entityType)';
            const guard = draft.updatedAt ? {'#seen': 'updatedAt'} : {};
            const guardValues = draft.updatedAt ? {':seen': draft.updatedAt} : {};
            let set: Item;
            if (untouched) {
                set = {payload: JSON.stringify({...payload, [key]: value}), updatedAt: timestamp};
            } else {
                const marked = new Set<string>((draft.conflictFields ?? []) as string[]);
                marked.add(key);
                set = {conflictFields: [...marked], updatedAt: timestamp};
            }
            const parts = kit.updateParts(set);
            return {
                Update: {
                    TableName: tables.draft,
                    Key: marshall({entityType: 'Store', entityId: draft.entityId}),
                    ConditionExpression: condition,
                    UpdateExpression: parts.UpdateExpression,
                    ExpressionAttributeNames: {...parts.ExpressionAttributeNames, ...guard},
                    ExpressionAttributeValues: {...(parts.ExpressionAttributeValues ?? {}), ...marshall(guardValues)},
                },
            };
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
                    await dynamo.send(new UpdateItemCommand({
                        TableName: tables.store, Key: marshall({id: storeId}), ConditionExpression: 'attribute_exists(id)',
                        ...kit.updateParts({faviconUrl: favicon, updatedAt: timestamp}),
                    }));
                    const draft = await kit.getItem(tables.draft, {entityType: 'Store', entityId: storeId});
                    if (draft?.payload) {
                        const payload = JSON.parse(draft.payload);
                        // Only a draft that now holds the new address (it took the suggestion) takes the new icon with it.
                        if (payload.url === url) {
                            await dynamo.send(new UpdateItemCommand({
                                TableName: tables.draft, Key: marshall({entityType: 'Store', entityId: storeId}),
                                ConditionExpression: 'attribute_exists(entityType)',
                                ...kit.updateParts({payload: JSON.stringify({...payload, faviconUrl: favicon}), updatedAt: timestamp}),
                            }));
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

        function applySuggestion({live, context: ctx, field, value, before, timestamp}: SuggestionApplication): Effects {
            const attribute = FIELD_SPECS[field as SuggestibleField].attribute;
            const clears = value === null;
            const set: Item = {updatedAt: timestamp, ...(clears ? {} : {[attribute]: value})};
            const remove: string[] = clears ? [attribute] : [];
            // A new website is a new chance: the "may be down" marker goes.
            if (field === 'url') remove.push('websiteDownAt');
            const steps: TransactWriteItem[] = [kit.update(tables.store, live.id, set, remove)];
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

        function onReportConfirmed({report, caller, live, context: ctx, note, unpublishReason: pickedArg, timestamp}: ReportConfirmation): Effects {
            const reason = report.reason as string;
            const steps: TransactWriteItem[] = [];
            let unpublishReason: UnpublishReason | undefined;
            if (reason === 'closed') {
                steps.push(kit.update(tables.store, live.id, {closedAt: timestamp, updatedAt: timestamp}));
                steps.push(auditRow(caller, live.id, {field: 'closedAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}));
            } else if (reason === 'website_dead') {
                steps.push(kit.update(tables.store, live.id, {websiteDownAt: timestamp, updatedAt: timestamp}));
                steps.push(auditRow(caller, live.id, {field: 'websiteDownAt', oldValue: null, newValue: timestamp, targetUserId: live.owner}));
            } else if (reason === 'duplicate' || reason === 'scam') {
                // The moderator may pick another reason than the report's; an owner confirming a report on their own store gives none.
                const picked: UnpublishReason = isOneOf(STORE_UNPUBLISH_REASONS, pickedArg) ? pickedArg : reason;
                unpublishReason = isStaff(caller) && !ctx.owned ? picked : undefined;
                const {set, remove} = unpublishFields(unpublishReason, note, picked === 'duplicate' ? report.relatedTargetId : undefined);
                steps.push(kit.update(tables.store, live.id, set, remove));
                steps.push(auditRow(caller, live.id, {
                    field: 'published', oldValue: live.published, newValue: false, targetUserId: live.owner, reason: unpublishReason ?? reason,
                }));
            }
            return {
                steps,
                afterCommit: () => Promise.all([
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
            await kit.transact([
                kit.update(tables.store, storeId, set, remove),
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

            await kit.transact([
                kit.update(tables.store, storeId, {updatedAt: now().toISOString()}, ['closedAt']),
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
            suggestible: FIELD_SPECS,
            loadLive,
            context,
            ownerOf: live => live.owner,
            // Anyone may report or suggest, but only for a store that is public; staff and the owner also see an offline one.
            mayFile: (live, {staff, owned}) => live.published === true || staff || owned,
            relatedExists: async storeId => Boolean(await loadLive(storeId)),
            reportChangesNothing: (reason, live) => (reason === 'closed' && Boolean(live.closedAt)) || (reason === 'website_dead' && (Boolean(live.websiteDownAt) || !live.url)),
            cleanValue,
            readValue: (field, live) => readSuggestionValue(FIELD_SPECS[field as SuggestibleField], live),
            onReportConfirmed,
            applySuggestion,
            operations: {unpublishStore, reopenStore},
        };
    };
}
