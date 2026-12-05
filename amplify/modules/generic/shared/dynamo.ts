import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {
    DeleteCommand,
    DynamoDBDocumentClient,
    GetCommand,
    PutCommand,
    QueryCommand,
    ScanCommand,
    TransactWriteCommand,
    UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {TransactWriteCommandInput} from '@aws-sdk/lib-dynamodb';
import {isDeepStrictEqual} from 'util';

/**
 * The ONE place Lambdas talk to DynamoDB: a small service on top of the DocumentClient (plain JS values in and out, no
 * AttributeValue maps, no manual marshalling). `get` is strongly consistent unless asked otherwise; `query` and `scan` are
 * eventually consistent (as before; a secondary index cannot do better).
 *
 * The client is injected (any object with `send`), so a Lambda's pure core stays testable without AWS: a test passes a
 * fake `send` that receives DocumentClient commands (`GetCommand`, `UpdateCommand`, ...) whose `input` holds plain values.
 * `createDocumentClient()` builds the real one for a handler.
 *
 * Expressions are built here, with generated placeholders: `#status` / `:status` for plain attribute names, `#_k0` /
 * `:_v0` for anything else (reserved words are safe because every name goes through a placeholder). A caller can bring
 * its own `Condition` (with its own placeholders); they are merged, and a placeholder bound twice to different things throws.
 */

export type Item = Record<string, any>;

/** What the service needs from a client: `DynamoDBDocumentClient`, or a fake in a test. */
export interface DocumentSender {
    send(command: any): Promise<any>;
}

/** A condition or filter expression with the placeholders it uses. */
export interface Condition {
    expression: string;
    names?: Record<string, string>;
    values?: Item;
}

/** Row with this `id` exists / does not exist (the Amplify models are keyed by `id`). */
export const ID_EXISTS: Condition = {expression: 'attribute_exists(id)'};
export const ID_MISSING: Condition = {expression: 'attribute_not_exists(id)'};

export interface UpdateSpec {
    /** `SET name = value`. Undefined values are skipped. A dotted name (`a.b`) is a nested path. */
    set?: Item;
    /** `REMOVE name`. */
    remove?: string[];
    /** `ADD name value`: numeric increment (creates the attribute at `value` when missing). */
    add?: Item;
    condition?: Condition;
}

export interface UpdateOptions extends UpdateSpec {
    /** What `update` resolves to: the attributes DynamoDB returns (`UPDATED_NEW` keeps only the touched ones). */
    returnValues?: 'ALL_NEW' | 'UPDATED_NEW' | 'ALL_OLD' | 'UPDATED_OLD';
}

export interface GetOptions {
    /** Strongly consistent read. Default true. */
    consistent?: boolean;
    /** Attributes to fetch (all when omitted). */
    projection?: string[];
}

export interface ScanOptions {
    /** Attributes to fetch (all when omitted). */
    projection?: string[];
    /** Strongly consistent read. Default false (a secondary index cannot be read consistently). */
    consistent?: boolean;
    /** Equality filter: every field must equal its value (ANDed). */
    where?: Item;
    /** Extra filter, ANDed with `where`. */
    filter?: Condition;
    /** Stop after this many rows (all pages are read otherwise). */
    limit?: number;
}

export interface QueryOptions extends ScanOptions {
    /** Secondary index name; the table itself when omitted. */
    index?: string;
    /** Equality on the key attributes: the partition key, optionally the sort key too. */
    key?: Item;
    /** Extra key condition (a sort-key range), ANDed with `key`. */
    keyCondition?: Condition;
}

/** One step of a transaction, built by `putStep` / `updateStep` / `deleteStep` / `checkStep`. */
export type TransactStep = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

const PLAIN_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Placeholder bookkeeping for one request. */
function createAliases() {
    const names: Record<string, string> = {};
    const values: Item = {};
    let spare = 0;

    function bindName(placeholder: string, attribute: string): string {
        if (names[placeholder] !== undefined && names[placeholder] !== attribute) {
            throw new Error(`Expression alias ${placeholder} is bound to both ${names[placeholder]} and ${attribute}`);
        }
        names[placeholder] = attribute;
        return placeholder;
    }

    return {
        /** Placeholder path for an attribute: `#a`, or `#a.#b` for the nested `a.b`. */
        path(attribute: string): string {
            return attribute.split('.').map(part => bindName(PLAIN_NAME.test(part) ? `#${part}` : `#_k${spare++}`, part)).join('.');
        },
        /** Value placeholder named after the attribute; an equal value reuses it, a different one gets a spare name. */
        value(attribute: string, value: unknown): string {
            const slug = attribute.replace(/\./g, '_');
            const base = PLAIN_NAME.test(slug) ? slug : `_v${spare++}`;
            let placeholder = `:${base}`;
            while (placeholder in values && !isDeepStrictEqual(values[placeholder], value)) placeholder = `:${base}_${spare++}`;
            values[placeholder] = value;
            return placeholder;
        },
        /** Takes over a caller's expression: its own placeholders are bound as they are. */
        condition(condition: Condition | undefined): string | undefined {
            if (!condition) return undefined;
            for (const [placeholder, attribute] of Object.entries(condition.names ?? {})) bindName(placeholder, attribute);
            for (const [placeholder, value] of Object.entries(condition.values ?? {})) {
                if (placeholder in values && !isDeepStrictEqual(values[placeholder], value)) {
                    throw new Error(`Expression alias ${placeholder} is bound to two different values`);
                }
                values[placeholder] = value;
            }
            return condition.expression;
        },
        /** `#a = :a AND #b = :b` for an equality map. */
        equals(fields: Item): string[] {
            return Object.entries(fields).map(([attribute, value]) => `${this.path(attribute)} = ${this.value(attribute, value)}`);
        },
        /** The placeholder maps of a request: empty maps are left out (DynamoDB rejects them). */
        maps() {
            return {
                ...(Object.keys(names).length ? {ExpressionAttributeNames: names} : {}),
                ...(Object.keys(values).length ? {ExpressionAttributeValues: values} : {}),
            };
        },
    };
}

function compileCondition(condition: Condition | undefined) {
    const aliases = createAliases();
    const expression = aliases.condition(condition);
    return {...(expression ? {ConditionExpression: expression} : {}), ...aliases.maps()};
}

function compileUpdate(spec: UpdateSpec) {
    const aliases = createAliases();
    const condition = aliases.condition(spec.condition);
    const sets = aliases.equals(Object.fromEntries(Object.entries(spec.set ?? {}).filter(([, value]) => value !== undefined)));
    const removes = (spec.remove ?? []).map(name => aliases.path(name));
    const adds = Object.entries(spec.add ?? {}).map(([name, value]) => `${aliases.path(name)} ${aliases.value(name, value)}`);
    const expression = [
        sets.length ? `SET ${sets.join(', ')}` : '',
        removes.length ? `REMOVE ${removes.join(', ')}` : '',
        adds.length ? `ADD ${adds.join(', ')}` : '',
    ].filter(Boolean).join(' ');
    if (!expression) throw new Error('An update needs something to set, remove or add');
    return {UpdateExpression: expression, ...(condition ? {ConditionExpression: condition} : {}), ...aliases.maps()};
}

/** A row without its undefined fields (what `removeUndefinedValues` does at the top level, without needing the client for it). */
const defined = (item: Item): Item => Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined));

export const putStep = (table: string, item: Item, options: { condition?: Condition } = {}): TransactStep => ({
    Put: {TableName: table, Item: defined(item), ...compileCondition(options.condition)},
});
export const updateStep = (table: string, key: Item, spec: UpdateSpec): TransactStep => ({
    Update: {TableName: table, Key: key, ...compileUpdate(spec)},
});
export const deleteStep = (table: string, key: Item, options: { condition?: Condition } = {}): TransactStep => ({
    Delete: {TableName: table, Key: key, ...compileCondition(options.condition)},
});
/** Cancels the whole transaction unless the condition holds on that row. */
export const checkStep = (table: string, key: Item, condition: Condition): TransactStep => ({
    ConditionCheck: {TableName: table, Key: key, ...compileCondition(condition), ConditionExpression: condition.expression},
});

// Steps for tables keyed by `id` (every Amplify model): insert a NEW row, patch an EXISTING one, delete by id.
export const insertStep = (table: string, item: Item): TransactStep => putStep(table, item, {condition: ID_MISSING});
export const patchStep = (table: string, id: string, set: Item, remove: string[] = []): TransactStep =>
    updateStep(table, {id}, {set, remove, condition: ID_EXISTS});
export const removeStep = (table: string, id: string): TransactStep => deleteStep(table, {id});

const errorName = (error: unknown): string | undefined => (error as { name?: string } | null | undefined)?.name;

/** A write's condition did not hold: a plain conditional write, or a transaction cancelled because of a condition. */
export function isConditionFailed(error: unknown): error is Error {
    if (errorName(error) === 'ConditionalCheckFailedException') return true;
    const reasons = (error as { CancellationReasons?: Array<{ Code?: string }> } | null | undefined)?.CancellationReasons;
    return errorName(error) === 'TransactionCanceledException' && Boolean(reasons?.some(reason => reason.Code === 'ConditionalCheckFailed'));
}

/** A transaction was cancelled, for any reason (a failed condition, or a conflict with a concurrent write). */
export function isTransactionCancelled(error: unknown): error is Error {
    return errorName(error) === 'TransactionCanceledException';
}

/** The real client: undefined fields are dropped, empty strings are stored as they are, numbers come back as numbers. */
export function createDocumentClient(): DynamoDBDocumentClient {
    return DynamoDBDocumentClient.from(new DynamoDBClient({}), {
        marshallOptions: {removeUndefinedValues: true, convertEmptyValues: false},
    });
}

export function createDynamo(client: DocumentSender) {
    function readInput(table: string, options: QueryOptions, count: boolean) {
        const aliases = createAliases();
        const keyParts = [...aliases.equals(options.key ?? {})];
        const keyCondition = aliases.condition(options.keyCondition);
        if (keyCondition) keyParts.push(keyCondition);
        const filterParts = aliases.equals(options.where ?? {});
        const filter = aliases.condition(options.filter);
        if (filter) filterParts.push(filterParts.length ? `(${filter})` : filter);
        const projection = options.projection?.map(name => aliases.path(name));
        return {
            TableName: table,
            ...(options.index ? {IndexName: options.index} : {}),
            ...(keyParts.length ? {KeyConditionExpression: keyParts.join(' AND ')} : {}),
            ...(filterParts.length ? {FilterExpression: filterParts.join(' AND ')} : {}),
            ...(projection?.length ? {ProjectionExpression: projection.join(', ')} : {}),
            ...(count ? {Select: 'COUNT'} : {}),
            ...(options.consistent ? {ConsistentRead: true} : {}),
            ...aliases.maps(),
        };
    }

    /** Pages through a query or scan until the end, or until `limit` rows are in. */
    async function readAll(make: (input: Item) => object, input: Item, limit?: number) {
        const items: Item[] = [];
        let count = 0;
        let start: Item | undefined;
        do {
            // DynamoDB's Limit counts rows read, not rows kept after a filter: only a plain read can use it.
            const page = await client.send(make({
                ...input,
                ...(start ? {ExclusiveStartKey: start} : {}),
                ...(limit !== undefined && !input.FilterExpression && !input.Select ? {Limit: limit - count} : {}),
            }));
            items.push(...(page.Items ?? []));
            count += page.Count ?? 0;
            start = page.LastEvaluatedKey;
        } while (start && (limit === undefined || count < limit));
        return {items: limit === undefined ? items : items.slice(0, limit), count};
    }

    return {
        /** One row by key, or undefined. */
        async get(table: string, key: Item, options: GetOptions = {}): Promise<Item | undefined> {
            const aliases = createAliases();
            const projection = options.projection?.map(name => aliases.path(name));
            const {Item: found} = await client.send(new GetCommand({
                TableName: table,
                Key: key,
                ...(options.consistent === false ? {} : {ConsistentRead: true}),
                ...(projection?.length ? {ProjectionExpression: projection.join(', ')} : {}),
                ...aliases.maps(),
            }));
            return found;
        },

        /** Writes a row (replacing any existing one unless the condition says otherwise). Undefined fields are dropped. */
        async put(table: string, item: Item, options: { condition?: Condition } = {}): Promise<void> {
            await client.send(new PutCommand({TableName: table, Item: defined(item), ...compileCondition(options.condition)}));
        },

        async delete(table: string, key: Item, options: { condition?: Condition } = {}): Promise<void> {
            await client.send(new DeleteCommand({TableName: table, Key: key, ...compileCondition(options.condition)}));
        },

        /** Resolves to the returned attributes when `returnValues` is given. */
        async update(table: string, key: Item, options: UpdateOptions): Promise<Item | undefined> {
            const {Attributes} = await client.send(new UpdateCommand({
                TableName: table,
                Key: key,
                ...compileUpdate(options),
                ...(options.returnValues ? {ReturnValues: options.returnValues} : {}),
            }));
            return Attributes;
        },

        /** Every matching row of a table or index, all pages (or the first `limit`). */
        async query(table: string, options: QueryOptions): Promise<Item[]> {
            return (await readAll(input => new QueryCommand(input as any), readInput(table, options, false), options.limit)).items;
        },

        /** How many rows match, without reading them (all pages). */
        async count(table: string, options: Omit<QueryOptions, 'limit' | 'projection'>): Promise<number> {
            return (await readAll(input => new QueryCommand(input as any), readInput(table, options, true))).count;
        },

        /** Every row whose fields equal `where` (and pass `filter`), all pages: for small, capped tables only. */
        async scan(table: string, options: ScanOptions = {}): Promise<Item[]> {
            return (await readAll(input => new ScanCommand(input as any), readInput(table, options, false), options.limit)).items;
        },

        /** All steps happen or none do. A cancelled transaction throws (see `isTransactionCancelled`, `isConditionFailed`). */
        async transactWrite(steps: TransactStep[]): Promise<void> {
            await client.send(new TransactWriteCommand({TransactItems: steps}));
        },
    };
}

export type Dynamo = ReturnType<typeof createDynamo>;
