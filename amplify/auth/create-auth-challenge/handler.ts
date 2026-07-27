import type {CreateAuthChallengeTriggerHandler} from 'aws-lambda';

// No secret is ever placed in the challenge parameters -- the frontend already holds the
// one-time link token (it was returned directly from link-federated-account's
// findLinkCandidate/linkFederatedAccount response) and submits it as the challenge answer.
// verify-auth-challenge-response/handler.ts independently looks up the expected token from
// the destination user's Cognito attributes, so nothing needs to round-trip through here.
export const handler: CreateAuthChallengeTriggerHandler = async (event) => {
    event.response.publicChallengeParameters = {};
    event.response.privateChallengeParameters = {};
    event.response.challengeMetadata = 'LINK_TOKEN_CHALLENGE';
    return event;
};
