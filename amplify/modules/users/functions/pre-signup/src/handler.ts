import type {PreSignUpTriggerEvent, PreSignUpTriggerHandler} from 'aws-lambda';
import {GetParameterCommand, SSMClient} from '@aws-sdk/client-ssm';
import {BETA} from '#shared/config';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {ForbiddenError} from '#shared/forbidden';
import {withSentry} from '#shared/sentry';
import {INVITE_INVALID} from '#modules/users/invites/invite-code';
import {createInviteStore, invitesTableName} from '#modules/users/invites/invite-store';

const ssm = new SSMClient({});
const dynamo = createDynamo(createDocumentClient());
let cachedSecretKey: string | undefined;

const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

async function getSecretKey(): Promise<string> {
    if (process.env.TURNSTILE_USE_REAL_KEY !== 'true') {
        return TURNSTILE_TEST_SECRET;
    }
    if (cachedSecretKey) return cachedSecretKey;
    const result = await ssm.send(new GetParameterCommand({
        Name: '/turnstile/SECRET_KEY',
        WithDecryption: true,
    }));
    cachedSecretKey = result.Parameter?.Value;
    if (!cachedSecretKey) throw new Error('TURNSTILE_SECRET_KEY SSM parameter is empty');
    return cachedSecretKey;
}

interface TurnstileResponse {
    success: boolean;
    'error-codes'?: string[];
}

async function verifyTurnstile(event: PreSignUpTriggerEvent): Promise<void> {
    const token = event.request.clientMetadata?.turnstileToken;
    if (!token) {
        throw new Error('CAPTCHA verification required. Please complete the challenge.');
    }

    const secretKey = await getSecretKey();

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({secret: secretKey, response: token}),
    });

    const result = (await res.json()) as TurnstileResponse;

    if (!result.success) {
        const codes = result['error-codes']?.join(', ') ?? 'unknown';
        console.warn(`Turnstile verification failed: ${codes}`);
        throw new Error('CAPTCHA verification failed. Please refresh and try again.');
    }
}

/** Closed beta: the sign-up holds its invite code until the email address is verified (`post-confirmation` redeems it). */
async function reserveInvite(event: PreSignUpTriggerEvent): Promise<void> {
    const reserved = await createInviteStore(dynamo, invitesTableName()).reserve(event.request.clientMetadata?.inviteCode, {
        username: event.userName,
        email: event.request.userAttributes.email ?? '',
    });
    // The frontend recognises this code in Cognito's message and asks for another invite.
    if (!reserved) throw new ForbiddenError(INVITE_INVALID);
}

const rawHandler: PreSignUpTriggerHandler = async (event) => {
    // Trigger source decides which signup path Cognito is processing. Native signups come through the
    // app form and must satisfy Turnstile; external providers do not include clientMetadata, so
    // running CAPTCHA there would incorrectly block every social signup.
    if (event.triggerSource === 'PreSignUp_SignUp') {
        await verifyTurnstile(event);
        if (BETA) await reserveInvite(event);
        return event;
    }

    // External-provider (social) signups are no longer auto-linked here -- linking an existing
    // native account now requires the user to interactively confirm their password (see
    // amplify/modules/users/functions/link-federated-account). This trigger just lets the federated signup
    // proceed; the frontend detects a link candidate and prompts for it right after sign-in. In the closed beta the
    // invite is asked there too: a new person's code is taken by `claimNativeUsername`.
    return event;
};

export const handler = withSentry(rawHandler);
