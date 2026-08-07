import type {VerifyAuthChallengeResponseTriggerHandler} from 'aws-lambda';
import {
    AdminGetUserCommand,
    AdminUpdateUserAttributesCommand,
    CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import {captureException, withSentry} from '../../shared/sentry';

const cognito = new CognitoIdentityProviderClient({});

// The ONLY valid answer to this challenge is the one-time token that
// link-federated-account/handler.ts wrote onto this exact user's `custom:linkToken` attribute
// (with a short `custom:linkTokenExp` expiry) right after successfully linking a federated
// identity to this native account. This is a security-sensitive gate: it must
// - compare against a value read fresh from Cognito (never trust anything from the event itself
//   beyond the username being verified),
// - reject if the token is missing, expired, or doesn't match,
// - and delete the token immediately after a successful check so it can never be reused, even if
//   the same correct answer is replayed.
const rawHandler: VerifyAuthChallengeResponseTriggerHandler = async (event) => {
    event.response.answerCorrect = false;

    const answer = event.request.challengeAnswer;
    if (!answer) return event;

    let expectedToken: string | undefined;
    let expiresAt: number | undefined;

    try {
        const user = await cognito.send(new AdminGetUserCommand({
            UserPoolId: event.userPoolId,
            Username: event.userName,
        }));
        expectedToken = user.UserAttributes?.find((attr) => attr.Name === 'custom:linkToken')?.Value;
        const expValue = user.UserAttributes?.find((attr) => attr.Name === 'custom:linkTokenExp')?.Value;
        expiresAt = expValue ? Number(expValue) : undefined;
    }
    catch (error) {
        captureException(error, {handler: 'verify-auth-challenge-response', stage: 'AdminGetUser'});
        console.error('[verify-auth-challenge-response] AdminGetUser failed', error);
        return event;
    }

    const isValid = Boolean(expectedToken)
        && expectedToken === answer
        && Boolean(expiresAt)
        && Date.now() < (expiresAt as number);

    if (!isValid) {
        return event;
    }

    // Single-use: clear the token immediately after a correct match so it can never be replayed.
    try {
        await cognito.send(new AdminUpdateUserAttributesCommand({
            UserPoolId: event.userPoolId,
            Username: event.userName,
            UserAttributes: [
                {Name: 'custom:linkToken', Value: ''},
                {Name: 'custom:linkTokenExp', Value: ''},
            ],
        }));
    }
    catch (error) {
        captureException(error, {handler: 'verify-auth-challenge-response', stage: 'AdminUpdateUserAttributes'});
        console.error('[verify-auth-challenge-response] failed to clear one-time token', error);
        return event;
    }

    event.response.answerCorrect = true;
    return event;
};

export const handler = withSentry(rawHandler);
