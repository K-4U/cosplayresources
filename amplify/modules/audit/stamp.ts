import {Stack} from 'aws-cdk-lib';
import {AUTH_PROVIDERS} from '#modules/users/auth/auth-providers';
import {CfnDataSource, CfnFunctionConfiguration, CfnResolver} from 'aws-cdk-lib/aws-appsync';

/**
 * A social sign-in that has not finished registering is signed in as Cognito's temporary user (`google_1156...`). It owns no
 * data in the app, and in the closed beta it has no invite, so it may not write either. Its name is always longer than the 20
 * characters a member's username can have, which keeps a member called `google_fan` out of this.
 */
const IS_TEMPORARY_USER = `username.length > 20 && (${AUTH_PROVIDERS.map(({key}) => `username.startsWith('${key}_')`).join(' || ')})`;

export const STAMP_CODE = `import {util} from '@aws-appsync/utils';
export function request(ctx) {
  if (!ctx.identity?.sub) util.unauthorized();
  const username = ctx.identity.username ?? '';
  if (${IS_TEMPORARY_USER}) util.unauthorized();
  ctx.args.input.lastModifiedBy = ctx.identity.sub;
  return {payload: null};
}
export function response(ctx) {
  return ctx.prev.result;
}`;

/** The models that opted in: those of the generated schema that declare `lastModifiedBy` (see `auditStampField`). */
export const auditedModels = (graphql: string) =>
    [...graphql.matchAll(/^type (\w+) @model[^{]*\{([\s\S]*?)^\}/gm)].filter(([, , body]) => /\blastModifiedBy:/.test(body!)).map(([, name]) => name!);

/**
 * Splices a JS function that overwrites `lastModifiedBy` with the caller's sub into the generated create / update pipeline
 * of every opted-in model, directly before the data resolver (a VTL resolver may hold JS functions). Throws when Amplify
 * no longer generates that pipeline.
 */
export function stampMutationPipelines(cfn: {cfnResolvers: Record<string, CfnResolver>; cfnDataSources: Record<string, CfnDataSource>}, models: string[]) {
    for (const field of models.flatMap(model => [`create${model}`, `update${model}`])) {
        const resolver = Object.values(cfn.cfnResolvers).find(r => r.typeName === 'Mutation' && r.fieldName === field);
        const functions = (resolver?.pipelineConfig as CfnResolver.PipelineConfigProperty | undefined)?.functions;
        if (!resolver || !functions || !JSON.stringify(Stack.of(resolver).resolve(functions.at(-1))).includes('DataResolverFn')) {
            throw new Error(`${field}: not a pipeline resolver ending in the data resolver`);
        }
        const stamp = new CfnFunctionConfiguration(Stack.of(resolver), `AuditStamp${field}`, {
            apiId: resolver.apiId,
            dataSourceName: cfn.cfnDataSources['NONE_DS']!.attrName,
            name: `${field}AuditStamp`,
            runtime: {name: 'APPSYNC_JS', runtimeVersion: '1.0.0'},
            code: STAMP_CODE,
        });
        resolver.pipelineConfig = {functions: [...functions.slice(0, -1), stamp.attrFunctionId, functions.at(-1)!]};
    }
}
