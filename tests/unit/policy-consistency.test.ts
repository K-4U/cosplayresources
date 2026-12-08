import {describe, expect, it} from 'vitest'
import {MODULES} from '@/modules'
import type {ScopedAction} from '@/modules/types'
import {allows, readSchemaAuth, type Caller, type Op} from './helpers/schemaAuth'

/**
 * Frontend vs backend: whatever a module's `groupActions` OFFERS the user (buttons, routes) must really be ALLOWED by
 * the Amplify authorization rules. If the UI shows "Edit" but the API would refuse, the user hits an error; this
 * catches that gap without any AWS access. (The reverse, the API being more permissive than the UI, is covered by
 * the explicit tables in schema-auth.test.ts.)
 */
const schema = readSchemaAuth()

// Module key (CASL subject) -> data model name, where they differ.
const MODEL_OF: Record<string, string> = {Featured: 'FeaturedCosplay', News: 'NewsItem', User: 'Profile', Feedback: 'Report'}

/** Modules without a data model of their own: custom queries only (the Lambda checks the group). */
const NO_MODEL = new Set(['Metrics'])

const CALLER_OF: Record<string, Caller['kind']> = {Unauthenticated: 'guest', User: 'user', Moderator: 'moderator'}

/** Offered by the UI but deliberately not an AppSync data operation. */
const NOT_A_DATA_WRITE: Record<string, string> = {
  'Store/Unauthenticated/read': 'Served by publicStores / publicStore (generic/publicRead.ts), not the model',
  'Tip/Unauthenticated/read': 'Served by publicTips / publicTip (generic/publicRead.ts), not the model',
  'News/Unauthenticated/read': 'Served by publicNewsItems / publicNewsItem (generic/publicRead.ts), not the model',
  'User/Unauthenticated/create': 'Signing up is a Cognito operation, not a write to the Profile model by an anonymous caller',
}
/** Offered by the UI, allowed through a custom mutation instead of the raw model operation. */
const VIA_MUTATION: Record<string, string> = {
  'Featured/Moderator/delete': 'removeFeaturedCosplay', // raw delete is disabled on the model
  'Comment/User/delete': 'softDeleteComment', // raw delete is disabled on the model
  'Comment/Moderator/delete': 'softDeleteComment',
}
/** KNOWN DEVIATIONS from the intended policy; `it.fails` turns red once fixed so the marker is removed. */
const KNOWN_GAP: Record<string, string> = {}

describe('frontend groupActions are backed by backend authorization rules', () => {
  for (const mod of MODULES) {
    const model = MODEL_OF[mod.key] ?? mod.key
    for (const [group, actions] of Object.entries(mod.groupActions ?? {})) {
      for (const scoped of (actions ?? []) as ScopedAction[]) {
        const [action, scope] = scoped.split(':') as [string, string | undefined]
        if (!['create', 'read', 'update', 'delete', 'report'].includes(action)) continue // 'admin' and 'review' are UI-only (the /admin area; the Lambda checks the group itself)

        const id = `${mod.key}/${group}/${action}`
        // `report` (and `suggestEdit`, same rule) is allowed through the feedback Lambda's mutation: the Report and Suggestion rows are written by it only
        if (action === 'report') VIA_MUTATION[id] = 'reportTarget'
        if (NOT_A_DATA_WRITE[id]) continue

        const caller = CALLER_OF[group]
        if (!caller) throw new Error(`Unmapped group "${group}" in the ${mod.key} module: map it in CALLER_OF`)

        const label = `${mod.key}: ${group} may ${scoped}  ->  backend allows it on ${VIA_MUTATION[id] ?? model}`
        const check = () => {
          const target = VIA_MUTATION[id] ? schema.get(VIA_MUTATION[id]!) : schema.get(model)
          expect(target, `${VIA_MUTATION[id] ?? model} not found in the schema`).toBeDefined()
          const op = (VIA_MUTATION[id] ? 'create' : action) as Op
          expect(allows(target!.rules, caller, op, {owner: scope === 'own'})).toBe(true)
        }
        if (KNOWN_GAP[id]) it.fails(`${label}  [KNOWN DEVIATION: ${KNOWN_GAP[id]}]`, check)
        else it(label, check)
      }
    }
  }

  it('every module key maps to a model that exists in the schema', () => {
    for (const mod of MODULES.filter(m => !NO_MODEL.has(m.key))) {
      const model = MODEL_OF[mod.key] ?? mod.key
      expect(schema.get(model)?.kind, `${mod.key} -> ${model}`).toBe('model')
    }
  })
})
