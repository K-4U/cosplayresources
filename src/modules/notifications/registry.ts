import type {NotificationTarget, NotificationTypeDeclaration, ParamsOf} from './declarations'
import {NOTIFICATION_DECLARATIONS} from './registry.generated'

/** PURE TypeScript (the notifications Lambda imports this). The aggregate of every module's declarations. */

type Declarations = typeof NOTIFICATION_DECLARATIONS
type DeclarationOf<M extends string> = Extract<Declarations[number], { module: M }>

export type NotificationModuleKey = Declarations[number]['module']
export type NotificationTypeKey<M extends NotificationModuleKey> = keyof DeclarationOf<M>['types'] & string

/** `to` is required for a `user` type and forbidden for a `staff` type. */
type Recipient<D extends NotificationTypeDeclaration> = D['audience'] extends 'user' ? { to: string } : { to?: never }

type TypeOf<M extends NotificationModuleKey, T extends NotificationTypeKey<M>> =
  DeclarationOf<M>['types'][T] extends infer D extends NotificationTypeDeclaration ? D : never

type RequestOf<M extends NotificationModuleKey, T extends NotificationTypeKey<M>> = {
  readonly module: M
  readonly type: T
  /** What it is about: opens when clicked, and what a staff "handled" stamp matches on. */
  readonly target: NotificationTarget
  /** Who did it: that person is never notified about their own action, and it feeds "handled by". */
  readonly actor?: string
  /** Send this at most once per recipient, however often it is requested (milestones). Max 200 characters. */
  readonly dedupeKey?: string
  readonly params: ParamsOf<TypeOf<M, T>>
} & Recipient<TypeOf<M, T>>

/** The argument of `notify()`: a union over every declared (module, type), so a typo or a missing `to` fails the type-check. */
export type NotificationRequest = {
  [M in NotificationModuleKey]: { [T in NotificationTypeKey<M>]: RequestOf<M, T> }[NotificationTypeKey<M>]
}[NotificationModuleKey]

/** The same union, as it arrives from the queue (untrusted: the Lambda validates it against the declarations). */
export interface RawNotificationRequest {
  module?: unknown
  type?: unknown
  to?: unknown
  target?: unknown
  actor?: unknown
  dedupeKey?: unknown
  params?: unknown
}

export interface DeclaredType {
  readonly module: string
  readonly type: string
  readonly declaration: NotificationTypeDeclaration
}

/** Every declared type, flat. */
export function allDeclaredTypes(declarations: readonly { module: string; types: Readonly<Record<string, NotificationTypeDeclaration>> }[] = NOTIFICATION_DECLARATIONS): DeclaredType[] {
  return declarations.flatMap((entry) =>
    Object.entries(entry.types).map(([type, declaration]) => ({module: entry.module, type, declaration})),
  )
}

export function findDeclaration(
  module: unknown,
  type: unknown,
  declarations: readonly { module: string; types: Readonly<Record<string, NotificationTypeDeclaration>> }[] = NOTIFICATION_DECLARATIONS,
): NotificationTypeDeclaration | undefined {
  if (typeof module !== 'string' || typeof type !== 'string') return undefined
  const entry = declarations.find((candidate) => candidate.module === module)
  if (!entry || !Object.prototype.hasOwnProperty.call(entry.types, type)) return undefined
  return entry.types[type]
}

/** Key of a type's on/off switch in the module's notification settings: `Store.suggestionFiled`. */
export function typeSettingKey(module: string, type: string): string {
  return `${module}.${type}`
}

/**
 * The key of the Notifications module and of its `ModuleSettings` row (`useSettings(NOTIFICATIONS_MODULE_KEY, NOTIFICATION_SETTINGS)`).
 * Here, with `isTypeEnabled`, because the notifications Lambda reads the same row to honour a recipient's switches.
 */
export const NOTIFICATIONS_MODULE_KEY = 'Notification' as const

/** Whether the person wants this type: only an explicit `false` on a mutable type mutes it (a missing row means all on). */
export function isTypeEnabled(values: Record<string, unknown> | undefined, module: string, type: string, mutable: boolean): boolean {
  if (!mutable) return true
  return values?.[typeSettingKey(module, type)] !== false
}
