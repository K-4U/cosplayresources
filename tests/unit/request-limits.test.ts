import {App, Duration, Stack} from 'aws-cdk-lib';
import {UserPool} from 'aws-cdk-lib/aws-cognito';
import {AmplifyGraphqlApi, AmplifyGraphqlDefinition} from '@aws-amplify/graphql-api-construct';
import {describe, expect, it} from 'vitest';
import {schema} from '../../amplify/data/resource';
import {CAP_CODE, capPublicLimit, limitRequestShape, MAX_PUBLIC_LIMIT, QUERY_DEPTH_LIMIT, RESOLVER_COUNT_LIMIT} from '../../amplify/modules/generic/requestLimits';

/**
 * Synthesizes the real schema (no deploy, no AWS call) like tests/unit/audit-stamp.test.ts: an Amplify upgrade that
 * reshapes the list pipelines fails here. Not covered: the JS running in AppSync (its logic is run below against a stub).
 */
const graphql = (schema as any).transform().schema as string;

function synthesize() {
    const stack = new Stack(new App(), 'Test');
    const api = new AmplifyGraphqlApi(stack, 'Api', {
        apiName: 'test',
        definition: AmplifyGraphqlDefinition.fromString(graphql),
        authorizationModes: {defaultAuthorizationMode: 'API_KEY', apiKeyConfig: {expires: Duration.days(30)}, userPoolConfig: {userPool: new UserPool(stack, 'Pool')}},
    });
    return api.resources.cfnResources;
}

const names = (resolver: {stack: Stack; pipelineConfig?: unknown}) =>
    ((resolver.pipelineConfig as {functions: string[]}).functions).map(fn => JSON.stringify(resolver.stack.resolve(fn)));

/** The cap function's own code, run against a stub of AppSync's `util`. */
function runCap(authType: string, args: Record<string, unknown>) {
    const body = CAP_CODE.replace(/^import .*$/m, '').replace(/export /g, '');
    const {request} = new Function('util', `${body}; return {request, response};`)({authType: () => authType});
    const ctx = {args: {...args}};
    request(ctx);
    return ctx.args;
}

describe('request limits', () => {
    it('sets the depth and resolver limits on the API', () => {
        const cfn = synthesize();
        limitRequestShape(cfn);
        expect(cfn.cfnGraphqlApi.queryDepthLimit).toBe(QUERY_DEPTH_LIMIT);
        expect(cfn.cfnGraphqlApi.resolverCountLimit).toBe(RESOLVER_COUNT_LIMIT);
    }, 120_000);

    it('puts the cap directly before the data resolver of every generated list query, and nowhere else', () => {
        const cfn = synthesize();
        const changed = capPublicLimit(cfn);
        expect(changed).toEqual(expect.arrayContaining(['listComments', 'listCommentByNewsItemId', 'listProfiles', 'listLocations', 'listStoreTags', 'listStores']));
        for (const resolver of Object.values(cfn.cfnResolvers)) {
            const capped = names(resolver).some(fn => fn.includes('CapPublicLimit'));
            expect(capped, resolver.fieldName).toBe(changed.includes(resolver.fieldName));
            if (capped) {
                const functions = names(resolver);
                expect(functions[functions.length - 2]).toContain('CapPublicLimit');
                expect(functions[functions.length - 1]).toContain('DataResolverFn');
            }
        }
        // A custom query that only starts with "list" has no data resolver: untouched.
        expect(changed).not.toContain('listGroupMembers');
    }, 120_000);

    it('lowers only an API key caller\'s limit, and only above the maximum', () => {
        expect(runCap('API Key Authorization', {limit: 100000}).limit).toBe(MAX_PUBLIC_LIMIT);
        expect(runCap('API Key Authorization', {limit: MAX_PUBLIC_LIMIT}).limit).toBe(MAX_PUBLIC_LIMIT);
        expect(runCap('API Key Authorization', {limit: 200}).limit).toBe(200);
        expect(runCap('API Key Authorization', {}).limit).toBeUndefined();
        expect(runCap('User Pool Authorization', {limit: 100000}).limit).toBe(100000);
        expect(runCap('IAM Authorization', {limit: 100000}).limit).toBe(100000);
    });
});
