import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {passwordChangedMessage} from './message';

test('password security notice uses account language and retains support and reset links', () => {
    const nl = passwordChangedMessage('set', 'nl', 'https://example.com', 'support@example.com');
    assert.match(nl.subject, /ingesteld/);
    assert.match(nl.html, /<html lang="nl"/);
    assert.match(nl.html, /Was jij dit niet/);
    assert.match(nl.html, /automatisch bericht/);
    assert.ok(nl.html.includes('mailto:support@example.com'));
    assert.ok(nl.html.includes('https://example.com/forgot-password'));

    const en = passwordChangedMessage('change', 'en', 'https://example.com', 'support@example.com');
    assert.match(en.subject, /changed/);
    assert.match(en.html, /<html lang="en"/);
    assert.match(en.html, /If this wasn't you/);
    assert.match(en.html, /automated message/);
});
