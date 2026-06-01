import {AbilityBuilder, createMongoAbility} from '@casl/ability'
import type {MongoAbility} from '@casl/ability'
import {ADMIN_SUBJECTS, MODULES} from '../modules'
import type {Action, BasePermissions, Subject} from '../modules'

export type {Action, Subject, AppModule, ModuleCategory, BasePermissions} from '../modules'
export {MODULES, ADMIN_SUBJECTS, PUBLIC_READ_SUBJECTS, getBaseUserPermissionStrings} from '../modules'

export type AppAbility = MongoAbility<[Action, Subject]>
export const createAbility = () => createMongoAbility<AppAbility>([])

const ACTIONS: readonly Action[] = ['create', 'read', 'update', 'delete', 'admin']
const SUBJECT_KEYS = new Set([...MODULES].map(m => m.key))

type CanChecker = Pick<AppAbility, 'can'> | ((action: Action, subject: Subject) => boolean)
type AppAbilityBuilder = AbilityBuilder<AppAbility>

function own(userId: string) {
  return {owner: userId} as const
}

function isAction(value: string): value is Action {
  return (ACTIONS as readonly string[]).includes(value)
}

function isSubject(value: string): value is Subject {
  return value === 'all' || SUBJECT_KEYS.has(value)
}

export function hasAnyAdminAccess(abilityOrCan: CanChecker): boolean {
  const can = typeof abilityOrCan === 'function'
    ? abilityOrCan
    : abilityOrCan.can.bind(abilityOrCan)
  return ADMIN_SUBJECTS.some(subject => can('admin', subject))
}

export function parseGroupsClaim(groupsClaim: unknown): string[] {
  if (Array.isArray(groupsClaim)) return groupsClaim.filter((g): g is string => typeof g === 'string')
  if (typeof groupsClaim === 'string' && groupsClaim) return [groupsClaim]
  return []
}

export function parsePermissionsClaim(claim: unknown): string[] | undefined {
  if (Array.isArray(claim)) {
    const permissions = claim.filter((p): p is string => typeof p === 'string')
    return permissions.length > 0 ? permissions : undefined
  }
  if (typeof claim !== 'string' || !claim.trim()) return undefined
  try {
    const parsed = JSON.parse(claim)
    if (Array.isArray(parsed)) {
      const permissions = parsed.filter((p): p is string => typeof p === 'string')
      return permissions.length > 0 ? permissions : undefined
    }
  } catch {
    if (claim.includes(':')) return [claim]
  }
  return undefined
}

export function applyBaseUserPermissions(can: AppAbilityBuilder['can'], userId: string) {
  for (const m of MODULES) {
    const bp = (m as {basePermissions?: BasePermissions}).basePermissions
    if (!bp) continue
    if (bp.read) can('read', m.key as Subject)
    if (bp.create) can('create', m.key as Subject)
    if (bp.update) can('update', m.key as Subject, own(userId) as any)
    if (bp.delete) can('delete', m.key as Subject, own(userId) as any)
  }
}

export function defineAbilityFor(groups: string[], userId: string, customPermissions?: string[]): AppAbility {
  const {can, build} = new AbilityBuilder<AppAbility>(createMongoAbility)

  if (customPermissions && customPermissions.length > 0) {
    for (const permission of customPermissions) {
      const [action, subject, scope] = permission.split(':') as [string?, string?, string?]
      if (!action || !subject || !isAction(action) || !isSubject(subject)) continue
      if (scope === 'own' && userId) {
        can(action, subject, own(userId) as any)
        continue
      }
      if (!scope) can(action, subject)
    }
  } else {
    if (userId) applyBaseUserPermissions(can, userId)

    if (groups.includes('Admin')) {
      for (const m of MODULES) {
        const actions = [...m.getActions()]
        if (actions.length > 0) {
          can(actions as Action[], m.key as Subject)
        }
      }
    } else if (groups.includes('Moderator')) {
      can('admin', ['Comment', 'AuditLog'] as Subject[])
      can('read', ['AuditLog', 'User'] as Subject[])
      can('update', 'Comment' as Subject)
      can('delete', 'Comment' as Subject)
    }
  }

  return build()
}
