import assert from 'node:assert/strict';
import {beforeEach, describe, it} from 'node:test';
import {createDynamo, type Item} from '#shared/dynamo';
import {formatInviteCode, normalizeInviteCode} from './invite-code';
import {createInviteStore} from './invite-store';

/** A one-table DynamoDB that really evaluates the store's conditions (=, <, AND, OR, IN, attribute_not_exists). */
function fakeTable() {
    const rows = new Map<string, Item>();
    const holds = (row: Item | undefined, input: any): boolean => {
        const expression: string | undefined = input.ConditionExpression;
        if (!expression) return true;
        const js = expression
            .replace(/attribute_not_exists\((\w+)\)/g, '(row.$1 === undefined)')
            .replace(/(\S+) IN \(([^)]*)\)/g, '[$2].includes($1)')
            .replace(/ AND /g, ' && ').replace(/ OR /g, ' || ').replace(/(?<![=!<>]) = /g, ' === ')
            .replace(/:(\w+)/g, (_, name) => JSON.stringify(input.ExpressionAttributeValues[`:${name}`]))
            .replace(/#(\w+)/g, (_, name) => `row.${input.ExpressionAttributeNames[`#${name}`]}`)
            .replace(/(?<![.\w"])(username|emailHash|reservedUntil)(?![\w"])/g, 'row.$1');
        return new Function('row', `return ${js}`)(row ?? {});
    };
    const refuse = () => Object.assign(new Error('refused'), {name: 'ConditionalCheckFailedException'});
    const client = {
        async send(command: any) {
            const {input} = command;
            switch (command.constructor.name) {
                case 'GetCommand':
                    return {Item: rows.get(input.Key.code)};
                case 'ScanCommand': {
                    const username = input.ExpressionAttributeValues?.[':username'];
                    return {Items: [...rows.values()].filter(row => !username || row.username === username)};
                }
                case 'DeleteCommand':
                    rows.delete(input.Key.code);
                    return {};
                case 'PutCommand':
                    if (!holds(rows.get(input.Item.code), input)) throw refuse();
                    rows.set(input.Item.code, input.Item);
                    return {};
                case 'UpdateCommand': {
                    const row = rows.get(input.Key.code);
                    if (!holds(row, input)) throw refuse();
                    const next: Item = {...input.Key, ...row};
                    const [sets, removes] = input.UpdateExpression.split(' REMOVE ');
                    for (const [, name, value] of sets.matchAll(/#(\w+) = (:\w+)/g)) next[name] = input.ExpressionAttributeValues[value];
                    for (const [, name] of (removes ?? '').matchAll(/#(\w+)/g)) delete next[name];
                    rows.set(input.Key.code, next);
                    return {};
                }
                default:
                    throw new Error(command.constructor.name);
            }
        },
    };
    return {rows, client};
}

const ANNA = {username: 'anna', email: 'Anna@example.com'};
const BO = {username: 'bo', email: 'bo@example.com'};
const HOUR = 60 * 60 * 1000;

describe('invite code', () => {
    it('reads what people type or paste: any case, with or without dash and spaces, or the whole link', () => {
        for (const input of ['K7MP-4XQR', ' k7mp 4xqr ', 'k7mp4xqr', 'https://www.cosplayresources.nl/signup?invite=K7MP-4XQR&x=1']) {
            assert.equal(normalizeInviteCode(input), 'K7MP4XQR', input);
        }
        assert.equal(formatInviteCode('K7MP4XQR'), 'K7MP-4XQR');
    });

    it('refuses anything that cannot be a code', () => {
        for (const input of ['', null, undefined, 'K7MP', 'K7MP-4XQR-9', 'K0MP-4XQR', 'https://example.com']) {
            assert.equal(normalizeInviteCode(input), undefined, String(input));
        }
    });
});

describe('invite store', () => {
    let table: ReturnType<typeof fakeTable>;
    let clock: number;
    let store: ReturnType<typeof createInviteStore>;
    let code: string;

    beforeEach(async () => {
        table = fakeTable();
        clock = Date.parse('2026-12-27T10:00:00Z');
        store = createInviteStore(createDynamo(table.client), 'Invites', () => new Date(clock));
        ({code} = await store.create('admin-sub', '  Anna from the Discord  '));
    });

    it('creates an open code with a trimmed note', () => {
        assert.equal(normalizeInviteCode(code), code);
        assert.deepEqual(table.rows.get(code), {code, status: 'open', note: 'Anna from the Discord', createdAt: '2026-12-27T10:00:00.000Z', createdBy: 'admin-sub'});
    });

    it('admits one person: reserve, redeem, and then nobody else', async () => {
        assert.equal(await store.reserve(formatInviteCode(code), ANNA), true);
        assert.equal(await store.redeem('anna', 'anna-sub'), true);
        const row = table.rows.get(code)!;
        assert.equal(row.status, 'used');
        assert.equal(row.usedBy, 'anna-sub');
        assert.equal(row.emailHash, undefined);
        assert.equal(row.reservedUntil, undefined);
        assert.equal(await store.check(code), 'used');
        assert.equal(await store.reserve(code, BO), false);
        assert.equal(await store.reserve(code, ANNA), false);
    });

    it('redeeming again for the same account is fine (Cognito retries its triggers), for another account it is not', async () => {
        await store.reserve(code, ANNA);
        await store.redeem('anna', 'anna-sub');
        assert.equal(await store.redeem('anna', 'anna-sub'), true);
        assert.equal(await store.redeem('anna', 'other-sub'), false);
        assert.equal(await store.redeem('bo', 'bo-sub'), false);
    });

    it('a held code can be retried with the same email or username, but not by somebody else', async () => {
        await store.reserve(code, ANNA);
        assert.equal(await store.check(code), 'valid');
        assert.equal(await store.reserve(code, BO), false);
        assert.equal(await store.reserve(code, {username: 'anna2', email: 'anna@example.com '}), true);
        assert.equal(await store.reserve(code, {username: 'anna2', email: 'typo-fixed@example.com'}), true);
        // The first username no longer holds it.
        assert.equal(await store.redeem('anna', 'anna-sub'), false);
        assert.equal(await store.redeem('anna2', 'anna-sub'), true);
    });

    it('a held code lapses after a day, but stays with its holder until somebody else takes it', async () => {
        await store.reserve(code, ANNA);
        clock += 23 * HOUR;
        assert.equal(await store.reserve(code, BO), false);
        clock += 2 * HOUR;
        assert.equal(await store.reserve(code, BO), true);
        assert.equal(await store.redeem('anna', 'anna-sub'), false);
    });

    it('revokes an open or held code, never a used one', async () => {
        await store.reserve(code, ANNA);
        assert.equal(await store.revoke(code), true);
        assert.equal(await store.check(code), 'revoked');
        assert.equal(await store.redeem('anna', 'anna-sub'), false);
        assert.equal(await store.reserve(code, ANNA), false);

        const second = await store.create('admin-sub');
        await store.reserve(second.code, BO);
        await store.redeem('bo', 'bo-sub');
        assert.equal(await store.revoke(second.code), false);
        assert.equal(await store.revoke('ZZZZ-ZZZZ'), false);
    });

    it('an unknown or malformed code is unknown and cannot be reserved', async () => {
        assert.equal(await store.check('ZZZZ-ZZZZ'), 'unknown');
        assert.equal(await store.check('nope'), 'unknown');
        assert.equal(await store.reserve('ZZZZ-ZZZZ', ANNA), false);
        assert.equal(await store.reserve(undefined, ANNA), false);
    });

    it('lists newest first, and deletes every row after the beta', async () => {
        clock += HOUR;
        const second = await store.create('admin-sub');
        assert.deepEqual((await store.list()).map(row => row.code), [second.code, code]);
        assert.equal(await store.deleteAll(), 2);
        assert.equal(table.rows.size, 0);
    });
});
