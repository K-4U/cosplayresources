import {Stack} from 'aws-cdk-lib';
import {CfnDataSource, CfnFunctionConfiguration, CfnGraphQLApi, CfnResolver} from 'aws-cdk-lib/aws-appsync';

/**
 * Limits on what ONE request may ask of the API. The API key is in the frontend bundle, so anyone can send requests with it
 * from anywhere: these limits hold for every caller (the app never gets near them) and keep a single request cheap.
 * They do NOT limit how many requests a client sends: that takes a rate limit in front (WAF or Cloudflare, see todo.md).
 */

/** How deeply a query may nest. The app's deepest selection is `listX { items { custom { field } } }`. */
export const QUERY_DEPTH_LIMIT = 8;
/**
 * How many resolvers one request may run (an alias, or a field with its own resolver, counts one each). The app sends one
 * operation per request and its default selections hold no relations, so it needs a handful; 300 aliases are refused.
 */
export const RESOLVER_COUNT_LIMIT = 50;
/** The most rows a list may ask for with the API key; the app's biggest ask is 1000 (all of a store's shops). Omitted: Amplify's 100. */
export const MAX_PUBLIC_LIMIT = 1000;

export const CAP_CODE = `import {util} from '@aws-appsync/utils';
export function request(ctx) {
  if (util.authType() === 'API Key Authorization' && ctx.args.limit > ${MAX_PUBLIC_LIMIT}) ctx.args.limit = ${MAX_PUBLIC_LIMIT};
  return {payload: null};
}
export function response(ctx) {
  return ctx.prev.result;
}`;

/** The generated `list<Model>` and `list<Model>By<Field>` resolvers: Query pipelines that end in the data resolver. */
const isListPipeline = (resolver: CfnResolver) => {
    const functions = (resolver.pipelineConfig as CfnResolver.PipelineConfigProperty | undefined)?.functions;
    return resolver.typeName === 'Query' && /^list[A-Z]/.test(resolver.fieldName)
        && !!functions && JSON.stringify(Stack.of(resolver).resolve(functions.at(-1))).includes('DataResolverFn');
};

/**
 * Splices a JS function that lowers an API key caller's `limit` to MAX_PUBLIC_LIMIT in front of the data resolver of every
 * generated list query (a custom query that merely starts with `list` is not one: it has no data resolver). Signed-in callers
 * keep their own `limit`. Returns the names it changed so a test can pin them.
 */
export function capPublicLimit(cfn: {cfnResolvers: Record<string, CfnResolver>; cfnDataSources: Record<string, CfnDataSource>}): string[] {
    const changed: string[] = [];
    for (const resolver of Object.values(cfn.cfnResolvers)) {
        if (!isListPipeline(resolver)) continue;
        const functions = (resolver.pipelineConfig as CfnResolver.PipelineConfigProperty).functions!;
        const cap = new CfnFunctionConfiguration(Stack.of(resolver), `CapPublicLimit${resolver.fieldName}`, {
            apiId: resolver.apiId,
            dataSourceName: cfn.cfnDataSources['NONE_DS']!.attrName,
            name: `${resolver.fieldName}CapPublicLimit`,
            runtime: {name: 'APPSYNC_JS', runtimeVersion: '1.0.0'},
            code: CAP_CODE,
        });
        resolver.pipelineConfig = {functions: [...functions.slice(0, -1), cap.attrFunctionId, functions.at(-1)!]};
        changed.push(resolver.fieldName);
    }
    return changed;
}

/** All of it, for the backend: the API-wide limits and the `limit` cap. */
export function limitRequestShape(cfn: {cfnGraphqlApi: CfnGraphQLApi; cfnResolvers: Record<string, CfnResolver>; cfnDataSources: Record<string, CfnDataSource>}) {
    cfn.cfnGraphqlApi.queryDepthLimit = QUERY_DEPTH_LIMIT;
    cfn.cfnGraphqlApi.resolverCountLimit = RESOLVER_COUNT_LIMIT;
    capPublicLimit(cfn);
}
