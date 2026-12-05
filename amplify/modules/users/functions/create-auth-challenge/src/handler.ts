import type {CreateAuthChallengeTriggerHandler} from 'aws-lambda';
import {withSentry} from '../../../../generic/shared/sentry';

// No secret is ever placed in the challenge parameters -- the frontend already holds the
// one-time link token (it was returned directly from link-federated-account's
// findLinkCandidate/linkFederatedAccount response) and submits it as the challenge answer.
// verify-auth-challenge-response/handler.ts independently looks up the expected token from
// the destination user's Cognito attributes, so nothing needs to round-trip through here.
const rawHandler: CreateAuthChallengeTriggerHandler = async (event) => {
    // Cognito silently rejects InitiateAuth with a generic NotAuthorizedException if
    // publicChallengeParameters is an empty object -- it must contain at least one entry, even
    // though nothing here is actually needed by the client (the one-time link token is already
    // held by the frontend, not delivered via this challenge).
    event.response.publicChallengeParameters = {prompt: 'link-token'};
    event.response.privateChallengeParameters = {};
    event.response.challengeMetadata = 'LINK_TOKEN_CHALLENGE';
    return event;
};

export const handler = withSentry(rawHandler);
