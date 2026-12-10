import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {mfaChangedMessage} from './message';

test('mfa notice names the admin on a reset and links support and the security page', () => {
    const en = mfaChangedMessage('reset', 'en', 'https://example.com', 'support@example.com', 'Alex');
    assert.match(en.subject, /turned off/);
    assert.match(en.html, /administrator \(Alex\) reset/);
    assert.ok(en.html.includes('mailto:support@example.com'));
    assert.ok(en.html.includes('https://example.com/preferences/security'));

    const nl = mfaChangedMessage('disabled', 'nl', 'https://example.com', 'support@example.com');
    assert.match(nl.subject, /uitgezet/);
    assert.match(nl.html, /zojuist uitgezet/);
});
