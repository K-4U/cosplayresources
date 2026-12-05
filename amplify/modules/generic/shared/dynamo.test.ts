import assert from 'node:assert/strict';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {PutCommand} from '@aws-sdk/lib-dynamodb';
import {
    checkStep,
    createDocumentClient,
    createDynamo,
    deleteStep,
    ID_EXISTS,
    ID_MISSING,
    insertStep,
    isConditionFailed,
    isTransactionCancelled,
    patchStep,
    putStep,
    removeStep,
    updateStep,
} from './dynamo';

/** Records every command and answers from a queue (one answer per call; the last one repeats). */
function fakeClient(...answers: any[]) {
    const sent: any[] = [];
    let call = 0;
    return {
        sent,
        client: {
            send: async (command: any) => {
                sent.push(command);
                const answer = answers[Math.min(call++, answers.length - 1)];
                if (answer instanceof Error) throw answer;
                return answer ?? {};
            },
        },
        input: (index = 0) => sent[index].input,
        name: (index = 0) => sent[index].constructor.name,
    };
}

describe('dynamo: get', () => {
    it('reads strongly consistent by default and returns the plain row', async () => {
        const fake = fakeClient({Item: {id: 'a', count: 3}});
        const row = await createDynamo(fake.client).get('T', {id: 'a'});
        assert.deepEqual(row, {id: 'a', count: 3});
        assert.equal(fake.name(), 'GetCommand');
        assert.deepEqual(fake.input(), {TableName: 'T', Key: {id: 'a'}, ConsistentRead: true});
    });

    it('can be eventually consistent, and fetches only the projected attributes through placeholders', async () => {
        const fake = fakeClient({});
        const row = await createDynamo(fake.client).get('T', {id: 'a'}, {consistent: false, projection: ['owner', 'name']});
        assert.equal(row, undefined);
        assert.equal(fake.input().ConsistentRead, undefined);
        assert.equal(fake.input().ProjectionExpression, '#owner, #name');
        assert.deepEqual(fake.input().ExpressionAttributeNames, {'#owner': 'owner', '#name': 'name'});
    });
});

describe('dynamo: update builder', () => {
    it('builds SET, REMOVE and ADD with one placeholder per attribute and per value', async () => {
        const fake = fakeClient({Attributes: {count: 4}});
        const result = await createDynamo(fake.client).update('T', {pk: 'x'}, {
            set: {status: 'done', updatedAt: 't1'},
            remove: ['note'],
            add: {count: 1},
            returnValues: 'UPDATED_NEW',
        });
        assert.deepEqual(result, {count: 4}, 'the returned attributes come back as plain values');
        const input = fake.input();
        assert.equal(fake.name(), 'UpdateCommand');
        assert.deepEqual(input.Key, {pk: 'x'});
        assert.equal(input.UpdateExpression, 'SET #status = :status, #updatedAt = :updatedAt REMOVE #note ADD #count :count');
        assert.deepEqual(input.ExpressionAttributeNames, {'#status': 'status', '#updatedAt': 'updatedAt', '#note': 'note', '#count': 'count'});
        assert.deepEqual(input.ExpressionAttributeValues, {':status': 'done', ':updatedAt': 't1', ':count': 1});
        assert.equal(input.ReturnValues, 'UPDATED_NEW');
        assert.equal(input.ConditionExpression, undefined);
    });

    it('resolves to undefined when no return values are asked for', async () => {
        assert.equal(await createDynamo(fakeClient({}).client).update('T', {id: 'a'}, {set: {a: 1}}), undefined);
    });

    it('skips undefined values, and keeps null, empty strings and false', async () => {
        const fake = fakeClient();
        await createDynamo(fake.client).update('T', {id: 'a'}, {set: {gone: undefined, nothing: null, empty: '', off: false}});
        assert.equal(fake.input().UpdateExpression, 'SET #nothing = :nothing, #empty = :empty, #off = :off');
        assert.deepEqual(fake.input().ExpressionAttributeValues, {':nothing': null, ':empty': '', ':off': false});
    });

    it('refuses an update with nothing in it, and leaves out empty placeholder maps', async () => {
        await assert.rejects(createDynamo(fakeClient().client).update('T', {id: 'a'}, {set: {gone: undefined}}), /something to set, remove or add/);
        const fake = fakeClient();
        await createDynamo(fake.client).update('T', {id: 'a'}, {remove: ['x']});
        assert.equal(fake.input().ExpressionAttributeValues, undefined, 'DynamoDB rejects an empty ExpressionAttributeValues');
    });

    it('puts names that are not plain identifiers (reserved characters, dots in the middle of a path) behind safe placeholders', async () => {
        const fake = fakeClient();
        await createDynamo(fake.client).update('T', {id: 'a'}, {set: {'with-dash': 1, 'pendingUpload.state': 'failed'}});
        const input = fake.input();
        assert.equal(input.UpdateExpression, 'SET #_k0 = :_v1, #pendingUpload.#state = :pendingUpload_state');
        assert.deepEqual(input.ExpressionAttributeNames, {'#_k0': 'with-dash', '#pendingUpload': 'pendingUpload', '#state': 'state'});
        assert.deepEqual(input.ExpressionAttributeValues, {':_v1': 1, ':pendingUpload_state': 'failed'});
    });

    it('merges the caller\'s own condition, with its own placeholders, next to the generated ones', async () => {
        const fake = fakeClient();
        await createDynamo(fake.client).update('T', {id: 'a'}, {
            set: {status: 'accepted'},
            condition: {expression: 'attribute_exists(id) AND #open = :open', names: {'#open': 'status'}, values: {':open': 'open'}},
        });
        const input = fake.input();
        assert.equal(input.ConditionExpression, 'attribute_exists(id) AND #open = :open');
        assert.equal(input.UpdateExpression, 'SET #status = :status');
        assert.deepEqual(input.ExpressionAttributeNames, {'#open': 'status', '#status': 'status'});
        assert.deepEqual(input.ExpressionAttributeValues, {':open': 'open', ':status': 'accepted'});
    });

    it('moves a generated value out of the way when the condition already uses that placeholder for something else', async () => {
        const fake = fakeClient();
        await createDynamo(fake.client).update('T', {id: 'a'}, {
            set: {version: 'new'},
            condition: {expression: '#version = :version', names: {'#version': 'version'}, values: {':version': 'old'}},
        });
        const input = fake.input();
        assert.match(input.UpdateExpression, /^SET #version = :version_\d+$/);
        assert.equal(input.ExpressionAttributeValues[':version'], 'old');
        assert.deepEqual(Object.values(input.ExpressionAttributeValues).sort(), ['new', 'old']);
    });

    it('throws when a caller\'s placeholders clash with each other', async () => {
        const fake = fakeClient();
        const dynamo = createDynamo(fake.client);
        await assert.rejects(dynamo.update('T', {id: 'a'}, {
            set: {a: 1}, remove: ['b'], condition: {expression: '#a = :x', names: {'#a': 'other'}},
        }), /alias #a is bound to both other and a/);
        assert.equal(fake.sent.length, 0);
    });
});

describe('dynamo: put and delete', () => {
    it('drops undefined fields of the row and passes a condition on', async () => {
        const fake = fakeClient();
        await createDynamo(fake.client).put('T', {id: 'a', note: undefined, count: 0}, {condition: ID_MISSING});
        assert.equal(fake.name(), 'PutCommand');
        assert.deepEqual(fake.input(), {TableName: 'T', Item: {id: 'a', count: 0}, ConditionExpression: 'attribute_not_exists(id)'});
    });

    it('puts without a condition by default, and deletes by key with an optional condition', async () => {
        const fake = fakeClient();
        const dynamo = createDynamo(fake.client);
        await dynamo.put('T', {id: 'a'});
        await dynamo.delete('T', {id: 'a'});
        await dynamo.delete('T', {id: 'b'}, {condition: ID_EXISTS});
        assert.equal(fake.input(0).ConditionExpression, undefined);
        assert.deepEqual(fake.input(1), {TableName: 'T', Key: {id: 'a'}});
        assert.equal(fake.name(1), 'DeleteCommand');
        assert.equal(fake.input(2).ConditionExpression, 'attribute_exists(id)');
    });
});

describe('dynamo: query', () => {
    it('reads every page of an index, following LastEvaluatedKey', async () => {
        const fake = fakeClient(
            {Items: [{id: 1}, {id: 2}], LastEvaluatedKey: {id: 2}},
            {Items: [{id: 3}], LastEvaluatedKey: {id: 3}},
            {Items: [{id: 4}]},
        );
        const rows = await createDynamo(fake.client).query('T', {index: 'byTarget', key: {targetId: 't1'}});
        assert.deepEqual(rows, [{id: 1}, {id: 2}, {id: 3}, {id: 4}]);
        assert.equal(fake.sent.length, 3);
        assert.equal(fake.name(), 'QueryCommand');
        assert.deepEqual(fake.input(0), {
            TableName: 'T',
            IndexName: 'byTarget',
            KeyConditionExpression: '#targetId = :targetId',
            ExpressionAttributeNames: {'#targetId': 'targetId'},
            ExpressionAttributeValues: {':targetId': 't1'},
        });
        assert.equal(fake.input(0).ExclusiveStartKey, undefined);
        assert.deepEqual(fake.input(1).ExclusiveStartKey, {id: 2});
        assert.deepEqual(fake.input(2).ExclusiveStartKey, {id: 3});
        assert.equal(fake.input(0).ConsistentRead, undefined, 'a secondary index cannot be read consistently');
    });

    it('ANDs the partition and sort key, a key condition and the filters', async () => {
        const fake = fakeClient({Items: []});
        await createDynamo(fake.client).query('T', {
            key: {pk: 'p', sk: 's'},
            keyCondition: {expression: '#created > :since', names: {'#created': 'createdAt'}, values: {':since': 'z'}},
            where: {status: 'open'},
            filter: {expression: '#n = :n OR #m = :m', names: {'#n': 'a', '#m': 'b'}, values: {':n': 1, ':m': 2}},
            projection: ['id'],
            consistent: true,
        });
        const input = fake.input();
        assert.equal(input.KeyConditionExpression, '#pk = :pk AND #sk = :sk AND #created > :since');
        assert.equal(input.FilterExpression, '#status = :status AND (#n = :n OR #m = :m)');
        assert.equal(input.ProjectionExpression, '#id');
        assert.equal(input.ConsistentRead, true);
        assert.equal(input.IndexName, undefined);
    });

    it('stops after `limit` rows without reading further pages, and asks DynamoDB for no more than it needs', async () => {
        const fake = fakeClient(
            {Items: [{id: 1}, {id: 2}], Count: 2, LastEvaluatedKey: {id: 2}},
            {Items: [{id: 3}, {id: 4}], Count: 2, LastEvaluatedKey: {id: 4}},
            {Items: [{id: 5}]},
        );
        const rows = await createDynamo(fake.client).query('T', {key: {pk: 'p'}, limit: 3});
        assert.deepEqual(rows, [{id: 1}, {id: 2}, {id: 3}]);
        assert.equal(fake.sent.length, 2);
        assert.equal(fake.input(0).Limit, 3);
        assert.equal(fake.input(1).Limit, 1);
    });

    it('leaves DynamoDB\'s own Limit out when a filter is used (it counts rows read, not rows kept)', async () => {
        const fake = fakeClient({Items: [{id: 1}], Count: 1});
        await createDynamo(fake.client).query('T', {key: {pk: 'p'}, where: {status: 'open'}, limit: 5});
        assert.equal(fake.input().Limit, undefined);
    });
});

describe('dynamo: count', () => {
    it('adds up the counts of every page without fetching rows', async () => {
        const fake = fakeClient({Count: 5, LastEvaluatedKey: {id: 'a'}}, {Count: 2});
        const total = await createDynamo(fake.client).count('Votes', {index: 'votesByTipId', key: {tipId: 't1'}, where: {value: 1}});
        assert.equal(total, 7);
        assert.equal(fake.input(0).Select, 'COUNT');
        assert.equal(fake.input(0).KeyConditionExpression, '#tipId = :tipId');
        assert.equal(fake.input(0).FilterExpression, '#value = :value');
        assert.deepEqual(fake.input(0).ExpressionAttributeValues, {':tipId': 't1', ':value': 1});
        assert.deepEqual(fake.input(1).ExclusiveStartKey, {id: 'a'});
    });
});

describe('dynamo: scan', () => {
    it('builds the equality filter and reads every page', async () => {
        const fake = fakeClient({Items: [{id: 1}], LastEvaluatedKey: {id: 1}}, {Items: [{id: 2}]});
        const rows = await createDynamo(fake.client).scan('T', {where: {owner: 'sub', status: 'open'}});
        assert.deepEqual(rows, [{id: 1}, {id: 2}]);
        assert.equal(fake.name(), 'ScanCommand');
        assert.equal(fake.input(0).FilterExpression, '#owner = :owner AND #status = :status');
        assert.deepEqual(fake.input(0).ExpressionAttributeNames, {'#owner': 'owner', '#status': 'status'});
        assert.deepEqual(fake.input(0).ExpressionAttributeValues, {':owner': 'sub', ':status': 'open'});
        assert.deepEqual(fake.input(1).ExclusiveStartKey, {id: 1});
    });

    it('scans a whole table when there is no filter, and sends no empty placeholder maps', async () => {
        const fake = fakeClient({Items: [{id: 1}]});
        assert.deepEqual(await createDynamo(fake.client).scan('T'), [{id: 1}]);
        assert.deepEqual(fake.input(), {TableName: 'T'});
    });
});

describe('dynamo: transactions', () => {
    it('sends the steps as one TransactWriteCommand', async () => {
        const fake = fakeClient();
        const steps = [
            insertStep('Audit', {id: 'n1', reason: undefined, who: 'me'}),
            patchStep('Report', 'r1', {status: 'done'}, ['note']),
            removeStep('Suggestion', 's1'),
            checkStep('Store', {id: 'st'}, ID_EXISTS),
        ];
        await createDynamo(fake.client).transactWrite(steps);
        assert.equal(fake.name(), 'TransactWriteCommand');
        assert.equal(fake.input().TransactItems.length, 4);

        const [put, update, del, check] = fake.input().TransactItems;
        assert.deepEqual(put, {Put: {TableName: 'Audit', Item: {id: 'n1', who: 'me'}, ConditionExpression: 'attribute_not_exists(id)'}});
        assert.equal(update.Update.TableName, 'Report');
        assert.deepEqual(update.Update.Key, {id: 'r1'});
        assert.equal(update.Update.UpdateExpression, 'SET #status = :status REMOVE #note');
        assert.equal(update.Update.ConditionExpression, 'attribute_exists(id)');
        assert.deepEqual(del, {Delete: {TableName: 'Suggestion', Key: {id: 's1'}}});
        assert.deepEqual(check, {ConditionCheck: {TableName: 'Store', Key: {id: 'st'}, ConditionExpression: 'attribute_exists(id)'}});
    });

    it('keeps every step\'s placeholders to itself', () => {
        const [first, second] = [
            updateStep('T', {id: 1}, {set: {status: 'a'}}),
            updateStep('T', {id: 2}, {set: {status: 'b'}}),
        ] as any[];
        assert.deepEqual(first.Update.ExpressionAttributeValues, {':status': 'a'});
        assert.deepEqual(second.Update.ExpressionAttributeValues, {':status': 'b'});
    });

    it('builds plain put and delete steps with an optional condition', () => {
        assert.deepEqual(putStep('T', {id: 'a'}), {Put: {TableName: 'T', Item: {id: 'a'}}});
        const guarded = deleteStep('T', {id: 'a'}, {condition: {expression: '#o = :o', names: {'#o': 'owner'}, values: {':o': 'me'}}}) as any;
        assert.equal(guarded.Delete.ConditionExpression, '#o = :o');
        assert.deepEqual(guarded.Delete.ExpressionAttributeValues, {':o': 'me'});
    });

    it('lets a cancelled transaction propagate', async () => {
        const cancelled = Object.assign(new Error('cancelled'), {name: 'TransactionCanceledException'});
        await assert.rejects(createDynamo(fakeClient(cancelled).client).transactWrite([removeStep('T', 'a')]), {name: 'TransactionCanceledException'});
    });
});

describe('dynamo: isConditionFailed and isTransactionCancelled', () => {
    const named = (name: string, extra: object = {}) => Object.assign(new Error(name), {name, ...extra});

    it('recognises a failed conditional write', () => {
        assert.equal(isConditionFailed(named('ConditionalCheckFailedException')), true);
    });

    it('recognises a transaction cancelled by a condition, but not by a conflict', () => {
        const byCondition = named('TransactionCanceledException', {CancellationReasons: [{Code: 'None'}, {Code: 'ConditionalCheckFailed'}]});
        const byConflict = named('TransactionCanceledException', {CancellationReasons: [{Code: 'TransactionConflict'}]});
        assert.equal(isConditionFailed(byCondition), true);
        assert.equal(isConditionFailed(byConflict), false);
        assert.equal(isConditionFailed(named('TransactionCanceledException')), false);
    });

    it('is false for anything else, including things that are not errors', () => {
        for (const other of [named('ValidationException'), new Error('boom'), 'text', undefined, null, {}]) {
            assert.equal(isConditionFailed(other), false);
            assert.equal(isTransactionCancelled(other), false);
        }
    });

    it('sees every cancelled transaction, whatever the reason', () => {
        assert.equal(isTransactionCancelled(named('TransactionCanceledException')), true);
        assert.equal(isTransactionCancelled(named('TransactionCanceledException', {CancellationReasons: [{Code: 'TransactionConflict'}]})), true);
        assert.equal(isTransactionCancelled(named('ConditionalCheckFailedException')), false);
    });
});

describe('dynamo: createDocumentClient', () => {
    const saved = {region: process.env.AWS_REGION, key: process.env.AWS_ACCESS_KEY_ID, secret: process.env.AWS_SECRET_ACCESS_KEY};
    // The client signs before it sends: dummy credentials and a region let a request get as far as the capture below.
    beforeEach(() => {
        process.env.AWS_REGION = 'eu-west-1';
        process.env.AWS_ACCESS_KEY_ID = 'test';
        process.env.AWS_SECRET_ACCESS_KEY = 'test';
    });
    afterEach(() => {
        for (const [name, value] of [['AWS_REGION', saved.region], ['AWS_ACCESS_KEY_ID', saved.key], ['AWS_SECRET_ACCESS_KEY', saved.secret]] as const) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    });

    it('is configured to drop undefined values and to keep empty strings', () => {
        const options = (createDocumentClient().config as any).translateConfig.marshallOptions;
        assert.equal(options.removeUndefinedValues, true);
        assert.equal(options.convertEmptyValues, false);
    });

    it('marshals a row for DynamoDB: undefined fields (also nested) are left out, "" and 0 stay, numbers stay numbers', async () => {
        const client = createDocumentClient();
        let body = '';
        client.middlewareStack.add(() => async (args: any) => {
            body = new TextDecoder().decode(args.request.body);
            return {output: {$metadata: {}}, response: {}} as any;
        }, {step: 'build', priority: 'low', name: 'captureBody'});

        await client.send(new PutCommand({
            TableName: 'T',
            Item: {id: 'a', empty: '', zero: 0, gone: undefined, nested: {drop: undefined, keep: true}, list: [1, 'x']},
        }));

        assert.deepEqual(JSON.parse(body).Item, {
            id: {S: 'a'},
            empty: {S: ''},
            zero: {N: '0'},
            nested: {M: {keep: {BOOL: true}}},
            list: {L: [{N: '1'}, {S: 'x'}]},
        });
    });
});
