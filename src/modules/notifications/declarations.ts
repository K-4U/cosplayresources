/**
 * What a module can notify about. PURE TypeScript on purpose (no Vue, no Amplify, no `@/` alias): the notifications
 * Lambda and `notify()` import these files from `amplify/` by relative path (precedent: `src/config/legal`).
 *
 * A module declares its types in `src/modules/<feature>/notifications.ts` (default export of `defineNotifications`) and
 * references them from `AppModule.notifications`. `npm run generate:notifications` collects them into
 * `registry.generated.ts`; `notify()` is typed from that aggregate, so a typo in a module or type key fails the type-check.
 */

/** outcome: what happened to something of yours; staff: work for moderators; engagement: social activity. */
export type NotificationCategory = 'outcome' | 'staff' | 'engagement'

/** `user`: one named recipient (`to`). `staff`: fans out over the Admin and Moderator groups (no `to`). */
export type NotificationAudience = 'user' | 'staff'

/** The shape of one param. A trailing `?` makes it optional. Params carry codes and ids, never user-written text. */
export type NotificationParamKind = 'string' | 'string?' | 'number' | 'number?' | 'boolean' | 'boolean?'

/** The thing a notification is about: its link, and what a staff "handled" stamp matches on. */
export interface NotificationTarget {
  /** Small fixed word, e.g. `store`, `locationSuggestion`. */
  readonly kind: string
  readonly id: string
}

export interface NotificationTypeDeclaration {
  readonly category: NotificationCategory
  readonly audience: NotificationAudience
  /** `false`: always on, the person cannot switch it off (moderation outcomes). */
  readonly mutable: boolean
  readonly params?: Readonly<Record<string, NotificationParamKind>>
  /**
   * Target kinds that have a sentence of their own (`<type>.<kind>`): two flows can share one type, and the default
   * `text` is the sentence of the main one (the stores' branch reports and store reports are both `reportFiled`).
   */
  readonly targetKinds?: readonly string[]
  /** Router path the notification opens. Runs in the browser; keep it a pure function of the target and the params. */
  readonly link: (target: NotificationTarget, params: Readonly<Record<string, string | number | boolean>>) => string
}

export interface ModuleNotifications<
  M extends string = string,
  T extends Readonly<Record<string, NotificationTypeDeclaration>> = Readonly<Record<string, NotificationTypeDeclaration>>,
> {
  /** The `AppModule.key` these types belong to. */
  readonly module: M
  /** Keyed by type, unique within the module. */
  readonly types: T
}

/** Identity helper that keeps the literal module and type keys for the typed `notify()`. */
export function defineNotifications<
  const M extends string,
  const T extends Readonly<Record<string, NotificationTypeDeclaration>>,
>(declaration: { module: M; types: T }): ModuleNotifications<M, T> {
  return declaration
}

type Scalar<K> = K extends `number${string}` ? number : K extends `boolean${string}` ? boolean : string
type RequiredKeys<P> = { [K in keyof P]: P[K] extends `${string}?` ? never : K }[keyof P]
type OptionalKeys<P> = { [K in keyof P]: P[K] extends `${string}?` ? K : never }[keyof P]

/** The params object a type asks for, derived from its `params` shape. */
export type ParamsOf<D extends NotificationTypeDeclaration> = D extends { readonly params: infer P }
  ? { [K in RequiredKeys<P>]: Scalar<P[K & keyof P]> } & { [K in OptionalKeys<P>]?: Scalar<P[K & keyof P]> }
  : Record<string, never>

/** Checks a params object against a declaration; returns the cleaned object, or null when it does not fit. */
export function cleanParams(
  declaration: NotificationTypeDeclaration,
  params: unknown,
): Record<string, string | number | boolean> | null {
  const shape = declaration.params ?? {}
  const given = (typeof params === 'object' && params !== null ? params : {}) as Record<string, unknown>
  const clean: Record<string, string | number | boolean> = {}
  for (const [name, kind] of Object.entries(shape)) {
    const value = given[name]
    const optional = kind.endsWith('?')
    if (value === undefined || value === null) {
      if (optional) continue
      return null
    }
    const base = optional ? kind.slice(0, -1) : kind
    if (typeof value !== base) return null
    if (typeof value === 'string' && value.length > 200) return null
    clean[name] = value as string | number | boolean
  }
  return clean
}
