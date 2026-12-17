import policy from 'virtual:e2e-schema-policy'

/**
 * The data schema's model authorization, enforced by the mock like AppSync does. The rules are read from `amplify/`
 * at build time (`e2eSchemaPolicy` in vite.config.ts, the reader of `tests/unit/schema-auth.test.ts`), so the mock
 * cannot drift from the schema. Same evaluation as `allows()` in `tests/unit/helpers/schemaAuth.ts`: a guest is the API
 * key, every signed-in call is a user pool call (the API key then does not apply), `owner` needs the record's owner
 * (any signed-in user may create), `group` needs the Cognito group. Field-level rules are not enforced.
 */
export type AuthOp = 'create' | 'read' | 'update' | 'delete'
export type AuthCaller = {userId: string; groups: string[]} | null

export function mayDo(model: string, op: AuthOp, caller: AuthCaller, record?: {owner?: unknown}): boolean {
  const entry = policy[model]
  if (!entry) return true // not a schema model (mock-only data)
  if (entry.disabledOps.includes(op)) return false
  return entry.rules.some((rule) => {
    if (!rule.ops.includes(op)) return false
    switch (rule.strategy) {
      case 'publicApiKey':
      case 'guest':
        return !caller
      case 'authenticated':
        return !!caller
      case 'owner':
        return !!caller && (op === 'create' || record?.owner === caller.userId)
      case 'group':
      case 'groups':
        return !!caller && rule.groups.some((group) => caller.groups.includes(group))
      default:
        return false
    }
  })
}

/** Whether the caller could read ANY row of the model (an owner rule counts: they read their own). False = AppSync refuses the call. */
export const mayReadAny = (model: string, caller: AuthCaller) => mayDo(model, 'read', caller, {owner: caller?.userId})

export const notAuthorized = (op: AuthOp, model: string) => ({
  data: null,
  errors: [{message: `Not Authorized to access ${op} on type ${model}`}],
})
