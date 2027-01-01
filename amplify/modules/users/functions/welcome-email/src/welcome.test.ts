import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {createWelcomeSender, processWelcomeRecords, welcomeMessage, type WelcomeDependencies} from './welcome';

test('welcome message includes the username, getting-started links, and localized content', () => {
    const nl = welcomeMessage('cosplayer<3', 'nl', 'https://example.com');
    assert.match(nl.subject, /Welkom/);
    assert.match(nl.html, /cosplayer&lt;3/);
    assert.match(nl.html, /<html lang="nl"/);
    assert.match(nl.html, /https:\/\/example.com\/tips/);
    assert.match(nl.html, /https:\/\/example.com\/stores/);
    assert.match(nl.html, /automatisch bericht/);

    const en = welcomeMessage('cosplayer', 'en', 'https://example.com');
    assert.match(en.subject, /Welcome/);
    assert.match(en.html, /Your username is/);
    assert.match(en.html, /<html lang="en"/);
    assert.match(en.html, /automated message/);
});

test('only sends for an existing, unsent profile with a verified Cognito email', async () => {
    let profile: {sent: boolean; username: string} | undefined;
    let verified = true;
    let sends = 0;
    const deps: WelcomeDependencies = {
        baseUrl: 'https://example.com',
        async findProfile() { return profile; },
        async getUser(username) {
            assert.equal(username, 'user');
            return {userId: 'sub', username: 'user', email: 'user@example.com', emailVerified: verified, locale: 'nl'};
        },
        async send(email, message) {
            assert.equal(email, 'user@example.com');
            assert.match(message.subject, /Welkom/);
            sends++;
        },
        async markSent() { profile = {sent: true, username: 'user'}; },
    };
    const send = createWelcomeSender(deps);
    await send('sub');
    assert.equal(sends, 0);
    profile = {sent: false, username: 'user'};
    verified = false;
    await assert.rejects(send('sub'), /verified email/);
    assert.equal(sends, 0);
    verified = true;
    await send('sub');
    await send('sub');
    assert.equal(sends, 1);
});

test('send failures do not mark a welcome email as sent', async () => {
    let marked = false;
    const send = createWelcomeSender({
        baseUrl: 'https://example.com',
        async findProfile() { return {sent: false, username: 'user'}; },
        async getUser() { return {userId: 'sub', username: 'user', email: 'user@example.com', emailVerified: true}; },
        async send() { throw new Error('SES unavailable'); },
        async markSent() { marked = true; },
    });

    await assert.rejects(send('sub'), /SES unavailable/);
    assert.equal(marked, false);
});

test('does not send if the profile username belongs to another account', async () => {
    let sent = false;
    const send = createWelcomeSender({
        baseUrl: 'https://example.com',
        async findProfile() { return {sent: false, username: 'other-user'}; },
        async getUser() { return {userId: 'other-sub', username: 'other-user', email: 'other@example.com', emailVerified: true}; },
        async send() { sent = true; },
        async markSent() { throw new Error('must not mark as sent'); },
    });
    await assert.rejects(send('sub'), /different Cognito user/);
    assert.equal(sent, false);
});

test('only profile inserts, not those of a data migration, trigger welcome mail and failed records are retried', async () => {
    const sent: string[] = [];
    const errors: unknown[] = [];
    const result = await processWelcomeRecords({Records: [
        {eventName: 'MODIFY', dynamodb: {NewImage: {userId: {S: 'modified'}}, SequenceNumber: '1'}},
        {eventName: 'INSERT', dynamodb: {NewImage: {userId: {S: 'failed'}}, SequenceNumber: '2'}},
        {eventName: 'INSERT', dynamodb: {NewImage: {userId: {S: 'created'}}, SequenceNumber: '3'}},
        {eventName: 'INSERT', dynamodb: {NewImage: {userId: {S: 'migrated'}, _migrationMark: {S: 'm1'}}, SequenceNumber: '4'}},
    ]}, async userId => {
        if (userId === 'failed') throw new Error('failed');
        sent.push(userId);
    }, error => errors.push(error));
    assert.deepEqual(sent, ['created']);
    assert.deepEqual(result.batchItemFailures, [{itemIdentifier: '2'}]);
    assert.equal(errors.length, 1);
});
