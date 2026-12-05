import type {MongoAbility} from '@casl/ability'
import {AbilityBuilder, createMongoAbility} from '@casl/ability'
import type {Action, AppGroup, ScopedAction, Subject} from '@/modules'
import {getEnabledModules, isModuleEnabled, MODULES} from '@/modules'

export type {Action, Subject, AppModule, AppGroup, ScopedAction} from '../modules'
export {MODULES} from '../modules'

export type AppAbility = MongoAbility<[Action, Subject]>
export const createAbility = () => createMongoAbility<AppAbility>([])

export const ACTIONS: readonly Action[] = ['create', 'read', 'update', 'delete', 'admin', 'review', 'report']

export function parseGroupsClaim(groupsClaim: unknown): string[] {
  if (Array.isArray(groupsClaim)) return groupsClaim.filter((g): g is string => typeof g === 'string')
  if (typeof groupsClaim === 'string' && groupsClaim) return [groupsClaim]
  return []
}

export function defineAbilityFor(groups: string[], userId: string): AppAbility {
  const {can, cannot, build} = new AbilityBuilder<AppAbility>(createMongoAbility)

    if (import.meta.env.DEV) {
        console.log('[Permissions] defineAbilityFor', {groups, userId})
    }

    if (groups.includes('Admin')) {
        can('manage' as Action, 'all')
        for (const mod of MODULES.filter(module => !module.enabled())) {
            cannot('manage' as Action, mod.key as Subject)
        }
        if (!isModuleEnabled('Feedback')) cannot('report', 'all')
        return build()
    }

    for (const group of ['Unauthenticated', ...groups] as AppGroup[]) {
        for (const mod of getEnabledModules()) {
            const groupActionsMap = mod.groupActions as Partial<Record<AppGroup, ScopedAction[]>> | undefined
            const actions = groupActionsMap?.[group] ?? []
            for (const scopedAction of actions) {
                const colonIdx = scopedAction.indexOf(':')
                if (colonIdx === -1) {
                    can(scopedAction as Action, mod.key as Subject)
                } else {
                    const action = scopedAction.slice(0, colonIdx) as Action
                    const scope = scopedAction.slice(colonIdx + 1)
                    if (scope === 'own' && userId) {
                        can(action, mod.key as Subject, {owner: userId} as any)
                    } else {
                        can(action, mod.key as Subject)
                    }
                }
            }
    }
  }

  if (!isModuleEnabled('Feedback')) cannot('report', 'all')
  return build()
}

/**
 * True when the user may open the admin area: Admins (`manage all`) and any group that holds the
 * `admin` or `review` action on at least one module (Moderators: `admin` on Featured, `review` on Feedback). The `/admin` hub only
 * lists the cards each user can access; every admin page still enforces its own `action`/`subject`.
 */
export function canAccessAdminArea(abilityToCheck: Pick<AppAbility, 'can'>): boolean {
  return abilityToCheck.can('admin', 'all') || getEnabledModules().some(mod => abilityToCheck.can('admin', mod.key as Subject) || abilityToCheck.can('review', mod.key as Subject))
}
