import {
    GetItemCommand,
    QueryCommand,
    ScanCommand,
    TransactWriteItemsCommand,
} from '@aws-sdk/client-dynamodb';
import type {AttributeValue, DynamoDBClient, TransactWriteItem} from '@aws-sdk/client-dynamodb';
import {marshall, unmarshall} from '@aws-sdk/util-dynamodb';

type Item = Record<string, any>;

/**
 * The few DynamoDB operations the feedback core and its module adapters share: reads, filtered scans, the update
 * expression builder and the transact-write step builders. Nothing here knows about a module.
 */
export function createDynamoKit(dynamo: Pick<DynamoDBClient, 'send'>) {
    async function getItem(table: string, key: Item): Promise<Item | undefined> {
        const {Item: found} = await dynamo.send(new GetItemCommand({TableName: table, Key: marshall(key), ConsistentRead: true}));
        return found ? unmarshall(found) : undefined;
    }

    /** Every row of a table's secondary index whose `targetId` is the given one. */
    async function queryByTarget(table: string, indexName: string, targetId: string): Promise<Item[]> {
        const rows: Item[] = [];
        let start: Record<string, AttributeValue> | undefined;
        do {
            const page = await dynamo.send(new QueryCommand({
                TableName: table,
                IndexName: indexName,
                KeyConditionExpression: '#targetId = :targetId',
                ExpressionAttributeNames: {'#targetId': 'targetId'},
                ExpressionAttributeValues: marshall({':targetId': targetId}),
                ExclusiveStartKey: start,
            }));
            rows.push(...(page.Items ?? []).map(row => unmarshall(row)));
            start = page.LastEvaluatedKey;
        } while (start);
        return rows;
    }

    /** Rows whose fields equal the given values. Both tables are moderated and capped per user, so a filtered scan does. */
    async function scanWhere(table: string, where: Item): Promise<Item[]> {
        const names = Object.keys(where);
        const rows: Item[] = [];
        let start: Record<string, AttributeValue> | undefined;
        do {
            const page = await dynamo.send(new ScanCommand({
                TableName: table,
                FilterExpression: names.map(name => `#${name} = :${name}`).join(' AND '),
                ExpressionAttributeNames: Object.fromEntries(names.map(name => [`#${name}`, name])),
                ExpressionAttributeValues: marshall(Object.fromEntries(names.map(name => [`:${name}`, where[name]]))),
                ExclusiveStartKey: start,
            }));
            rows.push(...(page.Items ?? []).map(row => unmarshall(row)));
            start = page.LastEvaluatedKey;
        } while (start);
        return rows;
    }

    function updateParts(set: Item, remove: string[] = []) {
        const names: Record<string, string> = {};
        const values: Item = {};
        const sets = Object.entries(set).map(([name, value]) => {
            names[`#${name}`] = name;
            values[`:${name}`] = value;
            return `#${name} = :${name}`;
        });
        const removes = remove.map(name => {
            names[`#${name}`] = name;
            return `#${name}`;
        });
        return {
            UpdateExpression: [sets.length ? `SET ${sets.join(', ')}` : '', removes.length ? `REMOVE ${removes.join(', ')}` : ''].filter(Boolean).join(' '),
            ExpressionAttributeNames: names,
            ...(Object.keys(values).length ? {ExpressionAttributeValues: marshall(values, {removeUndefinedValues: true})} : {}),
        };
    }

    const put = (table: string, item: Item): TransactWriteItem => ({
        Put: {TableName: table, Item: marshall(item, {removeUndefinedValues: true}), ConditionExpression: 'attribute_not_exists(id)'},
    });
    const del = (table: string, id: string): TransactWriteItem => ({Delete: {TableName: table, Key: marshall({id})}});
    const update = (table: string, id: string, set: Item, remove: string[] = []): TransactWriteItem => ({
        Update: {TableName: table, Key: marshall({id}), ConditionExpression: 'attribute_exists(id)', ...updateParts(set, remove)},
    });
    /** Decides a row only while it is still open: the first decision wins. */
    const decide = (table: string, id: string, set: Item, remove: string[] = []): TransactWriteItem => {
        const parts = updateParts(set, remove);
        return {
            Update: {
                TableName: table,
                Key: marshall({id}),
                ConditionExpression: 'attribute_exists(id) AND #open = :open',
                ...parts,
                ExpressionAttributeNames: {...parts.ExpressionAttributeNames, '#open': 'status'},
                ExpressionAttributeValues: {...(parts.ExpressionAttributeValues ?? {}), ...marshall({':open': 'open'})},
            },
        };
    };
    const transact = async (items: TransactWriteItem[]) => {
        await dynamo.send(new TransactWriteItemsCommand({TransactItems: items}));
    };
    const isCancelled = (error: unknown) => (error as Error)?.name === 'TransactionCanceledException';

    return {getItem, queryByTarget, scanWhere, updateParts, put, del, update, decide, transact, isCancelled};
}

export type DynamoKit = ReturnType<typeof createDynamoKit>;
