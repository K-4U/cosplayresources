import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import type {Context, CustomMessageTriggerEvent} from 'aws-lambda';
import {handler} from './handler';
import {signupConfirmationEmail} from './signup-email';

test('signup confirmation uses Dutch or English throughout and preserves the Cognito code token', () => {
    const nl = signupConfirmationEmail('{####}', 'nl');
    assert.match(nl.subject, /Bevestig/);
    assert.match(nl.html, /<html lang="nl"/);
    assert.match(nl.html, /Bevestig je e-mailadres/);
    assert.match(nl.html, /automatisch bericht/);
    assert.ok(nl.html.includes('{####}'));

    const en = signupConfirmationEmail('{####}', 'en');
    assert.match(en.subject, /Confirm/);
    assert.match(en.html, /<html lang="en"/);
    assert.match(en.html, /automated message/);
    assert.ok(en.html.includes('{####}'));
    assert.match(signupConfirmationEmail('{####}', undefined).html, /<html lang="nl"/);
});

test('signup and resend use request language before the stored Cognito locale', async () => {
    for (const triggerSource of ['CustomMessage_SignUp', 'CustomMessage_ResendCode'] as const) {
        const event: CustomMessageTriggerEvent = {
            version: '1', region: 'eu-central-1', userPoolId: 'pool', triggerSource, userName: 'user',
            callerContext: {awsSdkVersion: '1', clientId: 'client'},
            request: {userAttributes: {locale: 'en'}, clientMetadata: {language: 'nl'}, codeParameter: '{####}', linkParameter: '', usernameParameter: null},
            response: {smsMessage: null, emailMessage: null, emailSubject: null},
        };
        await handler(event, {} as Context, () => {});
        assert.match(event.response.emailSubject ?? '', /Bevestig/);
        assert.ok(event.response.emailMessage?.includes('{####}'));
        delete event.request.clientMetadata;
        await handler(event, {} as Context, () => {});
        assert.match(event.response.emailSubject ?? '', /Confirm/);
    }
});

test('password resets and invitations use account locale and preserve Cognito tokens', async () => {
    for (const triggerSource of ['CustomMessage_ForgotPassword', 'CustomMessage_AdminCreateUser'] as const) {
        const event: CustomMessageTriggerEvent = {
            version: '1', region: 'eu-central-1', userPoolId: 'pool', triggerSource, userName: 'user',
            callerContext: {awsSdkVersion: '1', clientId: 'client'},
            request: {userAttributes: {locale: 'nl', email: 'user@example.com'}, clientMetadata: {language: 'en'}, codeParameter: '{####}', linkParameter: '', usernameParameter: '{username}'},
            response: {smsMessage: null, emailMessage: null, emailSubject: null},
        };
        await handler(event, {} as Context, () => {});
        assert.match(event.response.emailMessage ?? '', /<html lang="nl"/);
        assert.match(event.response.emailMessage ?? '', /automatisch bericht/);
        assert.ok(event.response.emailMessage?.includes('{####}'));
        if (triggerSource === 'CustomMessage_AdminCreateUser') {
            assert.ok(event.response.emailMessage?.includes('{username}'));
        } else {
            assert.ok(event.response.emailMessage?.includes('code={####}&email=user%40example.com'));
        }
        event.request.userAttributes.locale = 'en';
        await handler(event, {} as Context, () => {});
        assert.match(event.response.emailMessage ?? '', /<html lang="en"/);
        assert.match(event.response.emailMessage ?? '', /automated message/);
    }
});
