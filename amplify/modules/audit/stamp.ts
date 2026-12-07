import {Stack} from 'aws-cdk-lib';
import {CfnDataSource, CfnFunctionConfiguration, CfnResolver} from 'aws-cdk-lib/aws-appsync';

const STAMP_CODE = `import {util} from '@aws-appsync/utils';
export function request(ctx) {
  if (!ctx.identity?.sub) util.unauthorized();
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
