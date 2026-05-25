/**
 * Pattern for co-locating an Amplify resource with its CDK post-init wiring.
 *
 * Usage:
 *   export const myModule: AmplifyModule<ReturnType<typeof defineFunction>> = {
 *     name: 'myModule',
 *     resource: defineFunction({ ... }),
 *     postInit(backend) { backend.myModule.resources.lambda.addToRolePolicy(...) },
 *   }
 *
 * In backend.ts:
 *   const modules = [myModule, ...]
 *   const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any)
 *   for (const mod of modules) mod.postInit?.(backend)
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AmplifyModule<TResource = unknown, TBackend = any> {
    /** Key used as the property name in defineBackend({ [name]: resource }). */
    readonly name: string
    /** The Amplify resource returned by defineFunction / defineAuth / defineData / etc. */
    readonly resource: TResource

    /** CDK escape-hatch wiring called after defineBackend(). Optional. */
    postInit?(backend: TBackend): void
}
