/**
 * Points the data API at its custom domain. The backend writes `custom.apiDomain` to `amplify_outputs.json` on the `main`
 * branch only; everywhere else the outputs keep the default AppSync endpoint. Subscriptions follow: Amplify derives
 * `wss://<domain>/graphql/realtime` from this url.
 */
export function withApiDomain<T extends object>(outputs: T): T {
    const {data, custom} = outputs as {data?: object, custom?: {apiDomain?: unknown}}
    const apiDomain = custom?.apiDomain
    if (!data || typeof apiDomain !== 'string' || !apiDomain) return outputs
    return {...outputs, data: {...data, url: `https://${apiDomain}/graphql`}}
}
