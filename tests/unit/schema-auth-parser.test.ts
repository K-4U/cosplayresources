import {mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {allows, readSchemaAuth} from './helpers/schemaAuth'

/** Proves the schema-auth guards can actually fail: the parser must see rules in a deliberately bad schema. */
function parse(schemaBody: string) {
  const dir = mkdtempSync(join(tmpdir(), 'schema-auth-'))
  const file = join(dir, 'resource.ts')
  writeFileSync(file, `import {a} from '@aws-amplify/backend'\nconst schema = a.schema({\n${schemaBody}\n})\n`)
  return readSchemaAuth(file)
}

describe('schema authorization parser', () => {
  it('reads strategies, groups and operation lists', () => {
    const schema = parse(`
      Thing: a.model({name: a.string()}).authorization(allow => [
        allow.publicApiKey().to(['read']),
        allow.owner().identityClaim('sub'),
        allow.group('Moderator').to(['read', 'update']),
        allow.authenticated().to(['create']),
      ]),
    `)
    const thing = schema.get('Thing')!
    expect(thing.kind).toBe('model')
    expect(thing.rules.map((r) => r.strategy)).toEqual(['publicApiKey', 'owner', 'group', 'authenticated'])
    expect(allows(thing.rules, 'guest', 'read')).toBe(true)
    expect(allows(thing.rules, 'guest', 'update')).toBe(false)
    expect(allows(thing.rules, 'user', 'create')).toBe(true)
    expect(allows(thing.rules, 'user', 'update')).toBe(false)
    expect(allows(thing.rules, 'user', 'update', {owner: true})).toBe(true)
    expect(allows(thing.rules, 'moderator', 'update')).toBe(true)
    expect(allows(thing.rules, 'moderator', 'delete')).toBe(false)
  })

  it('catches a public write that was added by mistake', () => {
    const schema = parse(`Oops: a.model({}).authorization(allow => [allow.publicApiKey()]),`)
    expect(allows(schema.get('Oops')!.rules, 'guest', 'delete')).toBe(true)
  })

  it('reads custom mutations and disabled operations', () => {
    const schema = parse(`
      Gone: a.model({}).disableOperations(['delete']).authorization(allow => [allow.group('Admin')]),
      doIt: a.mutation().returns(a.boolean()).authorization(allow => [allow.authenticated()]),
    `)
    expect(schema.get('Gone')!.disabledOps).toEqual(['delete'])
    expect(schema.get('doIt')!.kind).toBe('mutation')
    expect(allows(schema.get('doIt')!.rules, 'guest', 'create')).toBe(false)
  })

  it('treats get/list/sync/listen/search as read', () => {
    const schema = parse(`Feed: a.model({}).authorization(allow => [allow.guest().to(['list', 'get'])]),`)
    expect(schema.get('Feed')!.rules[0]!.ops).toEqual(['read'])
  })

  it('reads a module fragment (`export const xData = {...}` in data.ts)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'schema-auth-'))
    const file = join(dir, 'data.ts')
    writeFileSync(file, `import {a} from '@aws-amplify/backend'\nexport const thingsData = {\nThing: a.model({}).authorization(allow => [allow.publicApiKey()]),\n}\n`)
    const schema = readSchemaAuth(file)
    expect(schema.get('Thing')!.kind).toBe('model')
    expect(allows(schema.get('Thing')!.rules, 'guest', 'delete')).toBe(true)
  })

  it('finds every entry of the real schema (composer + all fragments)', () => {
    expect(readSchemaAuth().size).toBeGreaterThan(60)
  })
})
