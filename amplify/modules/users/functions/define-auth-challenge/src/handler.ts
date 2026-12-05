import type {DefineAuthChallengeTriggerHandler} from 'aws-lambda';
import {withSentry} from '../../../../generic/shared/sentry';

// This is the "single custom challenge" passwordless flow used exclusively to silently
// re-authenticate a user into their EXISTING native account immediately after
// link-federated-account has linked a federated identity to it (see
// functions/link-federated-account/handler.ts). It must never be reachable any other way --
// verify-auth-challenge-response/handler.ts is the actual gate that checks the one-time token.
const rawHandler: DefineAuthChallengeTriggerHandler = async (event) => {
    const session = event.request.session;

    if (session.length === 0) {
        event.response.challengeName = 'CUSTOM_CHALLENGE';
        event.response.issueTokens = false;
        event.response.failAuthentication = false;
        return event;
    }

    const lastAttempt = session[session.length - 1];
    if (lastAttempt?.challengeName === 'CUSTOM_CHALLENGE' && lastAttempt.challengeResult === true) {
        event.response.issueTokens = true;
        event.response.failAuthentication = false;
        return event;
    }

    // Any failed attempt, or more than one attempt, fails the whole sign-in -- this flow is
    // single-shot by design (the one-time token is also deleted after the first check).
    event.response.issueTokens = false;
    event.response.failAuthentication = true;
    return event;
};

export const handler = withSentry(rawHandler);
