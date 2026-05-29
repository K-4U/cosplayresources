/**
 * Pattern for co-locating an Amplify resource with its CDK post-init wiring.
 *
 * Usage:
 *   export const myModule = defineModule({
 *     name: 'myModule',
 *     resource: defineFunction({ ... }),
 *     postInit(backend) { backend.myModule.resources.lambda.addToRolePolicy(...) },
 *   })
 *
 * In backend.ts:
 *   const modules = [myModule, ...]
 *   registerModules(modules)
 *   const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any)
 *   for (const mod of modules) mod.postInit?.(backend)
 *
 * Anywhere else:
 *   import { getModule } from '../AmplifyModule'
 *   getModule('myModule').getResource()
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AmplifyModule<TResource = unknown, TBackend = any> {
    /** Key used as the property name in defineBackend({ [name]: resource }). */
    readonly name: string
    /** The Amplify resource returned by defineFunction / defineAuth / defineData / etc. */
    readonly resource: TResource

    /** Returns the resource. Implemented automatically by defineModule(). */
    getResource(): TResource
    /** CDK escape-hatch wiring called after defineBackend(). Optional. */
    postInit?(backend: TBackend): void
}

// ── Registry ──────────────────────────────────────────────────────────────────

const _registry = new Map<string, AmplifyModule>()

/**
 * Register an array of modules into the global registry.
 * Call this in backend.ts before postInit callbacks run.
 */
export function registerModules(modules: AmplifyModule[]): void {
    for (const mod of modules) _registry.set(mod.name, mod)
}

/**
 * Look up a registered module by name.
 * Throws if the module has not been registered yet.
 */
export function getModule<T extends AmplifyModule = AmplifyModule>(name: string): T {
    const mod = _registry.get(name)
    if (!mod) {
        throw new Error(
            `AmplifyModule '${name}' is not registered. ` +
            `Did you forget to add it to the modules array in backend.ts?`
        )
    }
    return mod as T
}

// ── Factory ───────────────────────────────────────────────────────────────────

/**
 * Create an AmplifyModule with getResource() implemented automatically.
 * This is the preferred way to define all Amplify resources.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function defineModule<TResource, TBackend = any>(def: {
    name: string
    resource: TResource
    postInit?(backend: TBackend): void
}): AmplifyModule<TResource, TBackend> {
    return {
        name: def.name,
        resource: def.resource,
        getResource(): TResource {
            return def.resource
        },
        postInit: def.postInit,
    }
}
