import {describe, expect, it} from 'vitest'
import {MODULES} from '@/modules'
import type {ScopedAction} from '@/modules/types'
import rules from './fixtures/backend-rules.json'

/**
 * Frontend vs backend: whatever a module's `groupActions` OFFERS the user (buttons, routes) must really be ALLOWED by
 * the API's authorization rules. If the UI shows "Edit" but the API would refuse, the user hits an error; this
 * catches that gap without any AWS access. The reverse (the API being more permissive than the UI) is covered by
 * `AuthorizationTest` in the backend.
 *
 * The rules come from `fixtures/backend-rules.json`, which `ModelRulesSnapshotTest` (backend/core) generates from
 * `Models.java` and keeps in step: change a model's rules, run the backend tests with `-Dregenerate=true`, commit.
 */
type Kind = 'guest' | 'user' | 'moderator' | 'admin'
type Op = 'create' | 'read' | 'update' | 'delete'
type Allowed = Record<string, boolean>

const models = rules.models as Record<string, Record<Kind, Allowed>>
const operations = rules.operations as Record<string, Record<Kind, boolean>>

// Module key (CASL subject) -> data model name, where they differ.
const MODEL_OF: Record<string, string> = {Featured: 'FeaturedCosplay', News: 'NewsItem', User: 'Profile'}

const CALLER_OF: Record<string, Kind> = {Unauthenticated: 'guest', User: 'user', Moderator: 'moderator'}

/** Offered by the UI but deliberately not a data operation. */
const NOT_A_DATA_WRITE: Record<string, string> = {
  'User/Unauthenticated/create': 'Signing up is a Cognito operation, not a write to the Profile model by an anonymous caller',
}
/** Offered by the UI, allowed through a custom operation instead of the raw model operation. */
const VIA_OPERATION: Record<string, string> = {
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
        if (!['create', 'read', 'update', 'delete'].includes(action)) continue // 'admin' is UI-only (the /admin area)

        const id = `${mod.key}/${group}/${action}`
        if (NOT_A_DATA_WRITE[id]) continue

        const caller = CALLER_OF[group]
        if (!caller) throw new Error(`Unmapped group "${group}" in the ${mod.key} module: map it in CALLER_OF`)

        const label = `${mod.key}: ${group} may ${scoped}  ->  backend allows it on ${VIA_OPERATION[id] ?? model}`
        const check = () => {
          if (VIA_OPERATION[id]) {
            expect(operations[VIA_OPERATION[id]!], `${VIA_OPERATION[id]} not found in backend-rules.json`).toBeDefined()
            expect(operations[VIA_OPERATION[id]!]![caller]).toBe(true)
            return
          }
          expect(models[model], `${model} not found in backend-rules.json`).toBeDefined()
          const key = (scope === 'own' ? `${action as Op}Own` : action) as string
          expect(models[model]![caller][key]).toBe(true)
        }
        if (KNOWN_GAP[id]) it.fails(`${label}  [KNOWN DEVIATION: ${KNOWN_GAP[id]}]`, check)
        else it(label, check)
      }
    }
  }

  it('every module key maps to a model that exists in the backend', () => {
    for (const mod of MODULES) {
      const model = MODEL_OF[mod.key] ?? mod.key
      expect(models[model], `${mod.key} -> ${model}`).toBeDefined()
    }
  })
})
