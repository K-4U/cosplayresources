import type {PreSignUpTriggerHandler} from 'aws-lambda';
import {GetParameterCommand, SSMClient} from '@aws-sdk/client-ssm';

const ssm = new SSMClient({});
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

export const handler: PreSignUpTriggerHandler = async (event) => {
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

    return event;
};
