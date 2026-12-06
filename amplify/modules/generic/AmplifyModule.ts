/**
 * Pattern for co-locating an Amplify resource with its CDK post-init wiring.
 *
 * Every module folder (`amplify/modules/<module>/`) has an `index.ts` that lists the AmplifyModules defined in it, and
 * `backend.ts` imports exactly ONE index per module and derives everything else from what they export:
 *
 *   // amplify/modules/<module>/functions/my-function/resource.ts
 *   export const myFunction = defineModule({
 *     name: 'myFunction',                  // key in defineBackend({[name]: resource}); never rename (it is a construct id)
 *     resource: myFunctionFn,              // defineFunction / defineAuth / defineStorage / defineData
 *     notifies: true,                      // optional: this Lambda sends notifications (bus name env + events:PutEvents)
 *     postInit(backend) { backend.myFunction.resources.lambda.addToRolePolicy(...) },
 *   })
 *
 *   // amplify/modules/<module>/index.ts
 *   export const <module>Modules: AmplifyModule[] = [myFunction, ...]
 *
 *   // amplify/backend.ts: one import and one spread per module
 *   const modules: AmplifyModule[] = [...usersModules, ...genericModules, ...]
 *   registerModules(modules)
 *   const backend = defineBackend(Object.fromEntries(modules.map(m => [m.name, m.resource])) as any)
 *   for (const mod of modules) mod.postInit?.(backend)
 *
 * Adding a function touches only its own module (resource.ts + the module's index.ts); adding a module is a new folder
 * with an index.ts plus ONE import line in backend.ts. `tests/unit/amplify-modules.test.ts` fails when a resource is
 * defined but not listed in an index, when an index is not imported by backend.ts, or when two modules share a name.
 *
 * Anywhere else:
 *   import { getModule } from '#modules/AmplifyModule'
 *   getModule('myFunction').getResource()
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AmplifyModule<TResource = unknown, TBackend = any> {
    /** Key used as the property name in defineBackend({ [name]: resource }). */
    readonly name: string
    /** The Amplify resource returned by defineFunction / defineAuth / defineData / etc. */
    readonly resource: TResource

    /** Returns the resource. Implemented automatically by defineModule(). */
    getResource(): TResource
    /**
     * True for a Lambda that sends notifications (`notify()` / `markHandled()`): after every postInit has run, backend.ts
     * gives it the notification bus name and `events:PutEvents` (`allowNotifying`, notifications module). Optional.
     */
    readonly notifies?: boolean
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
            `Did you forget to list it in its module's index.ts (amplify/modules/<module>/index.ts)?`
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
    notifies?: boolean
    postInit?(backend: TBackend): void
}): AmplifyModule<TResource, TBackend> {
    return {
        name: def.name,
        resource: def.resource,
        notifies: def.notifies,
        getResource(): TResource {
            return def.resource
        },
        postInit: def.postInit,
    }
}
