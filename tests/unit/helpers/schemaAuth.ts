import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import ts from 'typescript'

/**
 * Reads the authorization rules out of amplify/data/resource.ts WITHOUT importing it (importing would pull in the
 * whole Amplify/CDK function machinery) and without touching the file. The schema is a literal `a.schema({...})`
 * whose entries end in `.authorization(allow => [allow.group('Admin'), ...])`; this walks that syntax tree.
 */

export type Op = 'create' | 'read' | 'update' | 'delete'
export const ALL_OPS: readonly Op[] = ['create', 'read', 'update', 'delete']

export type Strategy = 'publicApiKey' | 'guest' | 'authenticated' | 'owner' | 'group' | 'groups' | 'custom' | 'resource'

export interface Rule {
  strategy: Strategy
  /** Set for `group('Admin')` / `groups([...])`. */
  groups: string[]
  ops: Op[]
}

export interface SchemaEntry {
  name: string
  kind: 'model' | 'query' | 'mutation' | 'other'
  rules: Rule[]
  /** `.disableOperations([...])` on a model. */
  disabledOps: string[]
}

// Amplify reads: get, list, sync, listen, search -> all 'read'.
const READ_ALIASES = new Set(['get', 'list', 'sync', 'listen', 'search', 'read'])

function stringLiterals(node: ts.Node): string[] {
  const found: string[] = []
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n)) found.push(n.text)
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}

function toOps(raw: string[]): Op[] {
  const ops = new Set<Op>()
  for (const op of raw) {
    if (READ_ALIASES.has(op)) ops.add('read')
    else if (op === 'create' || op === 'update' || op === 'delete') ops.add(op)
  }
  return [...ops]
}

/** `allow.group('Admin').to(['read'])` -> {strategy: 'group', groups: ['Admin'], ops: ['read']} */
function parseRule(expr: ts.Expression): Rule | null {
  let ops: Op[] | null = null
  let current: ts.Expression = expr
  let strategy: Strategy | null = null
  let groups: string[] = []

  while (ts.isCallExpression(current) || ts.isPropertyAccessExpression(current)) {
    if (ts.isCallExpression(current)) {
      const callee = current.expression
      if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text
        if (method === 'to') {
          ops = toOps(current.arguments.flatMap(stringLiterals))
          current = callee.expression
          continue
        }
        if (ts.isIdentifier(callee.expression) && callee.expression.text === 'allow') {
          strategy = method as Strategy
          if (method === 'group' || method === 'groups') groups = current.arguments.flatMap(stringLiterals)
          break
        }
        // identityClaim(), withClaimIn(), inheritIdentityPool()... only qualify the strategy underneath.
        current = callee.expression
        continue
      }
    }
    if (ts.isPropertyAccessExpression(current)) {
      // `allow.authenticated` used without a call (storage-style); not expected in data rules.
      if (ts.isIdentifier(current.expression) && current.expression.text === 'allow') {
        strategy = current.name.text as Strategy
      }
      break
    }
    break
  }
  if (!strategy) return null
  return {strategy, groups, ops: ops ?? [...ALL_OPS]}
}

/** The `allow => [ ... ]` argument of an `.authorization(...)` call. */
function rulesOf(call: ts.CallExpression): Rule[] {
  const [arg] = call.arguments
  if (!arg || !ts.isArrowFunction(arg)) return []
  const body = arg.body
  if (!ts.isArrayLiteralExpression(body)) return []
  return body.elements.flatMap((el) => {
    const rule = parseRule(el)
    return rule ? [rule] : []
  })
}

/** Walks a chain like `a.model({...}).identifier([...]).disableOperations(['delete']).authorization(...)`. */
function analyseChain(expr: ts.Expression): Omit<SchemaEntry, 'name'> {
  const entry: Omit<SchemaEntry, 'name'> = {kind: 'other', rules: [], disabledOps: []}
  let current: ts.Expression = expr
  while (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
    const callee = current.expression
    const method = callee.name.text
    if (method === 'authorization') entry.rules = rulesOf(current)
    else if (method === 'disableOperations') entry.disabledOps = current.arguments.flatMap(stringLiterals)
    else if (ts.isIdentifier(callee.expression) && callee.expression.text === 'a') {
      if (method === 'model') entry.kind = 'model'
      else if (method === 'query') entry.kind = 'query'
      else if (method === 'mutation') entry.kind = 'mutation'
    }
    current = callee.expression
  }
  return entry
}

export function readSchemaAuth(file = resolve(import.meta.dirname, '../../../amplify/data/resource.ts')): Map<string, SchemaEntry> {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true)
  const entries = new Map<string, SchemaEntry>()

  const visit = (node: ts.Node) => {
    // a.schema({ ...entries })
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'schema' &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'a'
    ) {
      const [objectArg] = node.arguments
      if (objectArg && ts.isObjectLiteralExpression(objectArg)) {
        for (const prop of objectArg.properties) {
          if (!ts.isPropertyAssignment(prop)) continue
          const name = prop.name.getText(source).replace(/^['"]|['"]$/g, '')
          entries.set(name, {name, ...analyseChain(prop.initializer)})
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return entries
}

// ---------------------------------------------------------------------------------------------------------------
// Evaluating the rules: "may this caller do this operation?"

export type Caller = {
  /** guest = API key only; user = signed in, no group; moderator / admin are signed in with that Cognito group. */
  kind: 'guest' | 'user' | 'moderator' | 'admin'
}

const GROUPS_OF: Record<Caller['kind'], string[]> = {guest: [], user: ['User'], moderator: ['User', 'Moderator'], admin: ['User', 'Admin']}

export function allows(rules: Rule[], caller: Caller['kind'], op: Op, opts: {owner?: boolean} = {}): boolean {
  const signedIn = caller !== 'guest'
  return rules.some((rule) => {
    if (!rule.ops.includes(op)) return false
    switch (rule.strategy) {
      case 'publicApiKey':
        return true // anyone holding the public API key, i.e. every caller of the site
      case 'guest':
        return caller === 'guest'
      case 'authenticated':
        return signedIn
      case 'owner':
        // Any signed-in user may CREATE (they become the owner); read/update/delete need to be the owner.
        return signedIn && (op === 'create' || Boolean(opts.owner))
      case 'group':
      case 'groups':
        return rule.groups.some((g) => GROUPS_OF[caller].includes(g))
      default:
        return false
    }
  })
}
