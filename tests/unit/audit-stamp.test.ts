import {App, Duration, Stack} from 'aws-cdk-lib';
import {UserPool} from 'aws-cdk-lib/aws-cognito';
import {AmplifyGraphqlApi, AmplifyGraphqlDefinition} from '@aws-amplify/graphql-api-construct';
import {describe, expect, it} from 'vitest';
import {schema} from '../../amplify/data/resource';
import {auditedModels, STAMP_CODE, stampMutationPipelines} from '../../amplify/modules/audit/stamp';

/**
 * The stamp is spliced into resolver pipelines Amplify generates (a CDK escape hatch). This synthesizes the real schema
 * (no deploy, no AWS call) so an Amplify upgrade that reshapes the pipelines fails here. Not covered: the JS running in AppSync.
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

/** Runs the stamp's request handler as plain JS; `unauthorized()` ends a resolver, so it throws here. */
function runStamp(identity: {sub: string; username?: string} | null) {
    const body = STAMP_CODE.replace(/^import.*$/m, '').replaceAll('export function', 'function');
    const ctx = {identity, args: {input: {} as Record<string, unknown>}};
    const util = {unauthorized: () => { throw new Error('Unauthorized'); }};
    new Function('util', 'ctx', `${body}\nrequest(ctx);`)(util, ctx);
    return ctx.args.input;
}

describe('audit stamp', () => {
    it('stamps a member, and refuses a guest and the temporary user of an unfinished social sign-up', () => {
        expect(runStamp({sub: 's1', username: 'cosplayer'})).toEqual({lastModifiedBy: 's1'});
        expect(runStamp({sub: 's1', username: 'google_fan'})).toEqual({lastModifiedBy: 's1'});
        expect(() => runStamp(null)).toThrow('Unauthorized');
        expect(() => runStamp({sub: 's1', username: 'google_115629384756102938475'})).toThrow('Unauthorized');
        expect(() => runStamp({sub: 's1', username: 'discord_80351110224678912'})).toThrow('Unauthorized');
    });

    it('every model declaring lastModifiedBy gets the stamp directly before the data resolver of its create and update', () => {
        const models = auditedModels(graphql);
        expect(models).toEqual(expect.arrayContaining(['Store', 'Tip', 'NewsItem', 'FeaturedCosplay', 'Profile', 'Comment', 'StoreTag', 'StoreTagCategory', 'TipTag', 'TipTagCategory']));
        expect(models).not.toContain('AuditLog');
        const cfn = synthesize();
        stampMutationPipelines(cfn, models);
        for (const resolver of Object.values(cfn.cfnResolvers)) {
            const stamped = names(resolver).some(fn => fn.includes('AuditStamp'));
            const expected = resolver.typeName === 'Mutation' && models.some(model => [`create${model}`, `update${model}`].includes(resolver.fieldName));
            expect(stamped, resolver.fieldName).toBe(expected);
            if (expected) {
                const functions = names(resolver);
                expect(functions[functions.length - 2]).toContain('AuditStamp');
                expect(functions[functions.length - 1]).toContain('DataResolverFn');
            }
        }
    }, 120_000);

    it('fails loudly when a pipeline no longer ends in the data resolver or a mutation is missing', () => {
        const cfn = synthesize();
        expect(() => stampMutationPipelines(cfn, ['Nope'])).toThrow(/not a pipeline resolver/);
        const create = Object.values(cfn.cfnResolvers).find(r => r.fieldName === 'createStore')!;
        create.pipelineConfig = {functions: ['other']};
        expect(() => stampMutationPipelines(cfn, ['Store'])).toThrow(/data resolver/);
    }, 120_000);
});
