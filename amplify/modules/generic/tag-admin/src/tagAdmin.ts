import {randomUUID} from 'crypto';
import {callerOf, type Caller} from '#shared/caller';
import {createDynamo, ID_EXISTS, insertStep, isConditionFailed, isTransactionCancelled, updateStep, type DocumentSender, type Item} from '#shared/dynamo';
import {ForbiddenError} from '#shared/forbidden';

/**
 * Pure core of the tag admin Lambda. A merge replaces a tag by another one everywhere, a delete takes it out everywhere;
 * then the tag itself is marked deleted. That mark comes LAST, so a run that failed halfway is simply run again.
 * Everywhere = stores or tips (deleted ones too), their drafts, and for a store tag open suggested edits and material mappings.
 */
export type TagModel = 'StoreTag' | 'TipTag';

export interface TagAdminArguments {
    model?: string | null;
    tagId?: string | null;
    targetId?: string | null;
}

export interface TagUsage {
    /** Stores or tips with the tag, drafts included; an item and its draft count once. */
    items: number;
    /** Materials linked to the tag (store tags only). */
    materials: number;
}

type TableName = TagModel | 'Store' | 'Tip' | 'Draft' | 'Suggestion' | 'MaterialMapping' | 'AuditLog';

export interface TagAdminDeps {
    client: DocumentSender;
    tables: Record<TableName, string>;
    now?: () => Date;
    newId?: () => string;
}

const ITEM_MODEL = {StoreTag: 'Store', TipTag: 'Tip'} as const;
const MAX_ATTEMPTS = 5;
/** The `targetModule` and `field` of a suggested change to a store's tags (the Store feedback adapter). */
const STORE_TAG_SUGGESTION = {targetModule: 'Store', field: 'tags', status: 'open'};

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;

/** `ids` with `tagId` replaced by `targetId`, or without it. No duplicates. */
export function replaceTag(ids: string[], tagId: string, targetId?: string): string[] {
    return [...new Set(ids.flatMap(id => id !== tagId ? [id] : targetId ? [targetId] : []))];
}

function parse(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        // Not JSON: nobody can read it, so it holds no tag.
        return undefined;
    }
}

const listOf = (value: unknown): string[] => Array.isArray(value) ? value : [];
const draftTags = (draft: Item) => listOf((parse(draft.payload) as Item | null | undefined)?.tagIds);

export function createTagAdmin({client, tables, now = () => new Date(), newId = randomUUID}: TagAdminDeps) {
    const dynamo = createDynamo(client);

    function auditRow(caller: Caller, row: Item): Item {
        const timestamp = now().toISOString();
        return {id: newId(), actorId: caller.sub, actorName: caller.name, ...row, createdAt: timestamp, updatedAt: timestamp, __typename: 'AuditLog'};
    }

    /**
     * Writes one row, as long as `write` is given the version that is in the table: when somebody else changed the row in
     * between, it is read again. `write` resolves without writing when there is nothing left to change.
     */
    async function rewrite(table: string, key: Item, scanned: Item, write: (row: Item) => Promise<void>) {
        let row: Item | undefined = scanned;
        for (let attempt = 1; row; attempt++) {
            try {
                return await write(row);
            } catch (error) {
                if ((!isConditionFailed(error) && !isTransactionCancelled(error)) || attempt === MAX_ATTEMPTS) throw error;
                row = await dynamo.get(table, key);
            }
        }
    }

    async function itemsAndDrafts(model: TagModel, tagId: string) {
        const entityType = ITEM_MODEL[model];
        const [items, drafts] = await Promise.all([
            dynamo.scan(tables[entityType], {consistent: true}),
            dynamo.scan(tables.Draft, {consistent: true, where: {entityType}}),
        ]);
        return {
            items: items.filter(item => listOf(item.tagIds).includes(tagId)),
            drafts: drafts.filter(draft => draftTags(draft).includes(tagId)),
        };
    }

    async function usage(model: TagModel, tagId: string): Promise<TagUsage> {
        const [{items, drafts}, mappings] = await Promise.all([
            itemsAndDrafts(model, tagId),
            model === 'StoreTag' ? dynamo.scan(tables.MaterialMapping, {where: {tagId}}) : [],
        ]);
        const ids = [...items.filter(item => !item.deletedAt).map(item => item.id), ...drafts.filter(draft => !draft.deletedAt).map(draft => draft.entityId)];
        return {items: new Set(ids).size, materials: new Set(mappings.map(mapping => materialKey(mapping))).size};
    }

    async function rewriteItems(model: TagModel, caller: Caller, tagId: string, targetId?: string) {
        const entityType = ITEM_MODEL[model];
        const {items, drafts} = await itemsAndDrafts(model, tagId);

        for (const item of items) {
            await rewrite(tables[entityType], {id: item.id}, item, async row => {
                const before = listOf(row.tagIds);
                if (!before.includes(tagId)) return;
                const after = replaceTag(before, tagId, targetId);
                // With its own audit row: the audit stream only knows who edited the item last, not who merged the tag.
                await dynamo.transactWrite([
                    updateStep(tables[entityType], {id: row.id}, {
                        set: {tagIds: after},
                        condition: {expression: '#was = :was', names: {'#was': 'tagIds'}, values: {':was': before}},
                    }),
                    insertStep(tables.AuditLog, auditRow(caller, {
                        entityType, entityId: row.id, entityLabel: row.title ?? row.name, action: 'update', field: 'tagIds',
                        oldValue: JSON.stringify(before), newValue: JSON.stringify(after),
                        ...(row.owner && row.owner !== caller.sub ? {targetUserId: row.owner} : {}),
                    })),
                ]);
            });
        }

        for (const draft of drafts) {
            const key = {entityType, entityId: draft.entityId};
            await rewrite(tables.Draft, key, draft, async row => {
                const ids = draftTags(row);
                if (!ids.includes(tagId)) return;
                await dynamo.update(tables.Draft, key, {
                    set: {payload: JSON.stringify({...parse(row.payload) as Item, tagIds: replaceTag(ids, tagId, targetId)})},
                    condition: {expression: '#was = :was', names: {'#was': 'payload'}, values: {':was': row.payload}},
                });
            });
        }
    }

    /** Open suggested edits: the proposed tags, and the tags the store had at the time. An empty proposal can only be declined. */
    async function rewriteSuggestions(tagId: string, targetId?: string) {
        for (const suggestion of await dynamo.scan(tables.Suggestion, {consistent: true, where: STORE_TAG_SUGGESTION})) {
            await rewrite(tables.Suggestion, {id: suggestion.id}, suggestion, async row => {
                if (row.status !== 'open') return;
                const set: Item = {};
                for (const field of ['proposedValue', 'baseValue']) {
                    const ids = listOf(parse(row[field]));
                    if (ids.includes(tagId)) set[field] = JSON.stringify(replaceTag(ids, tagId, targetId));
                }
                if (!Object.keys(set).length) return;
                await dynamo.update(tables.Suggestion, {id: row.id}, {
                    set,
                    condition: {expression: '#status = :open AND #was = :was', names: {'#status': 'status', '#was': 'proposedValue'}, values: {':open': 'open', ':was': row.proposedValue}},
                });
            });
        }
    }

    /** Re-points the materials. A row that would say the same as another one goes; the last row of a material stays, without a tag. */
    async function rewriteMappings(tagId: string, targetId?: string) {
        let mappings = await dynamo.scan(tables.MaterialMapping, {consistent: true});
        for (const mapping of mappings.filter(row => row.tagId === tagId)) {
            const others = mappings.filter(row => row.id !== mapping.id && materialKey(row) === materialKey(mapping));
            const redundant = targetId ? others.some(row => row.tagId === targetId) : others.length > 0;
            if (redundant) {
                await dynamo.delete(tables.MaterialMapping, {id: mapping.id});
                mappings = mappings.filter(row => row.id !== mapping.id);
            } else {
                await dynamo.update(tables.MaterialMapping, {id: mapping.id}, {
                    ...(targetId ? {set: {tagId: targetId}} : {remove: ['tagId']}),
                    condition: ID_EXISTS,
                });
                mappings = mappings.map(row => row.id === mapping.id ? {...row, tagId: targetId} : row);
            }
        }
    }

    async function retire(model: TagModel, caller: Caller, tagId: string, target?: Item): Promise<TagUsage> {
        const tag = await dynamo.get(tables[model], {id: tagId});
        if (!tag) throw new Error('Tag not found');

        const used = await usage(model, tagId);
        await rewriteItems(model, caller, tagId, target?.id);
        if (model === 'StoreTag') {
            await rewriteSuggestions(tagId, target?.id);
            await rewriteMappings(tagId, target?.id);
        }

        if (!tag.deletedAt) {
            const timestamp = now().toISOString();
            await dynamo.transactWrite([
                updateStep(tables[model], {id: tagId}, {set: {deletedAt: timestamp, updatedAt: timestamp, lastModifiedBy: caller.sub}, condition: ID_EXISTS}),
                insertStep(tables.AuditLog, auditRow(caller, {
                    entityType: model, entityId: tagId, entityLabel: tag.name, action: 'soft_delete',
                    ...(target ? {field: 'mergedInto', newValue: JSON.stringify({id: target.id, name: target.name, ...used})} : {newValue: JSON.stringify(used)}),
                })),
            ]);
        }
        return used;
    }

    return async function tagAdmin(operation: string | undefined, identity: unknown, args: TagAdminArguments): Promise<TagUsage> {
        const caller = callerOf(identity);
        // AppSync only lets Admins call these; checked again here so the Lambda never depends on the schema alone.
        if (!caller.sub || !caller.groups.includes('Admin')) throw new ForbiddenError('Unauthorized: Admin only', {reason: 'not_admin'});

        const {model, tagId, targetId} = args;
        if (model !== 'StoreTag' && model !== 'TipTag') throw new Error('Invalid tag type');
        if (!isId(tagId)) throw new Error('Invalid tag id');

        switch (operation) {
            case 'tagUsage':
                return usage(model, tagId);
            case 'deleteTag':
                return retire(model, caller, tagId);
            case 'mergeTags': {
                if (!isId(targetId) || targetId === tagId) throw new Error('Invalid target tag');
                const target = await dynamo.get(tables[model], {id: targetId});
                if (!target || target.deletedAt) throw new Error('Target tag not found');
                return retire(model, caller, tagId, target);
            }
            default:
                throw new Error(`Unsupported field: ${operation}`);
        }
    };
}

function materialKey(mapping: Item): string {
    return String(mapping.materialName ?? '').trim().toLowerCase();
}
