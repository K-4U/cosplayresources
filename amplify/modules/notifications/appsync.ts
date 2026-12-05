import {Sha256} from '@aws-crypto/sha256-js';
import {HttpRequest} from '@smithy/protocol-http';
import {SignatureV4} from '@smithy/signature-v4';

/**
 * A minimal IAM-signed GraphQL call to this app's AppSync API. Used by Lambdas that must write through AppSync (not
 * straight to DynamoDB) because the write has to reach the subscriptions of open browsers. The caller's role needs
 * `appsync:GraphQL` (schema-level `allow.resource(fn)` in amplify/data/resource.ts grants it).
 */

export interface GraphqlError {
    message?: string;
    errorType?: string;
}

export interface GraphqlResponse<T = unknown> {
    data?: T | null;
    errors?: GraphqlError[];
}

export type GraphqlRequest = <T = unknown>(query: string, variables: Record<string, unknown>) => Promise<GraphqlResponse<T>>;

export interface AppSyncClientDeps {
    endpoint: string;
    region: string;
    credentials: { accessKeyId: string; secretAccessKey: string; sessionToken?: string };
    fetch?: typeof fetch;
}

export function createAppSyncClient(deps: AppSyncClientDeps): GraphqlRequest {
    const url = new URL(deps.endpoint);
    const signer = new SignatureV4({
        service: 'appsync',
        region: deps.region,
        credentials: deps.credentials,
        sha256: Sha256,
    });
    const doFetch = deps.fetch ?? fetch;

    return async function request<T>(query: string, variables: Record<string, unknown>): Promise<GraphqlResponse<T>> {
        const body = JSON.stringify({query, variables});
        const signed = await signer.sign(new HttpRequest({
            method: 'POST',
            protocol: url.protocol,
            hostname: url.hostname,
            path: url.pathname,
            headers: {'content-type': 'application/json', host: url.hostname},
            body,
        }));
        const response = await doFetch(deps.endpoint, {method: 'POST', headers: signed.headers as Record<string, string>, body});
        if (!response.ok) throw new Error(`AppSync answered ${response.status}`);
        return await response.json() as GraphqlResponse<T>;
    };
}

/**
 * The client of a Lambda: credentials from the function's own role, endpoint from AMPLIFY_DATA_GRAPHQL_ENDPOINT. Amplify
 * adds that variable itself to every function that `allow.resource(fn)` grants on the data schema; its value is read from
 * SSM by the banner Amplify puts in the function bundle, so it exists at runtime but not in the synthesized template.
 */
export function appSyncClientFromEnv(): GraphqlRequest {
    const endpoint = process.env.AMPLIFY_DATA_GRAPHQL_ENDPOINT;
    if (!endpoint) throw new Error('AMPLIFY_DATA_GRAPHQL_ENDPOINT is not set: the function needs allow.resource() on the data schema');
    return createAppSyncClient({
        endpoint,
        region: process.env.AWS_REGION!,
        credentials: {
            accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
            sessionToken: process.env.AWS_SESSION_TOKEN,
        },
    });
}
