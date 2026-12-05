import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import ts from 'typescript'
import {App, Stack} from 'aws-cdk-lib'
import {Template} from 'aws-cdk-lib/assertions'
import {Role, ServicePrincipal} from 'aws-cdk-lib/aws-iam'
import {Bucket} from 'aws-cdk-lib/aws-s3'
import {describe, expect, it} from 'vitest'
import {MEMBER_OWNED_PREFIXES, memberOwnedStoragePath} from '@amplify/modules/generic/shared/member-keys'
import {grantMembersOwnFolders, IDENTITY_ID_VARIABLE} from '@amplify/modules/generic/storage/member-access'

/**
 * Who may WRITE or DELETE in the bucket, asserted from amplify/modules/generic/storage/config.ts (read statically, nothing is
 * deployed) plus the group-role policy it adds. Why this matters: in Amplify Gen 2 the `{entity_id}` token is enforced
 * per user ONLY by `allow.entity('identity')`; in guest / authenticated / groups rules it silently becomes `*`.
 */

type StorageRule = {strategy: string; arg: string; actions: string[]}

function readStorageRules(): Record<string, StorageRule[]> {
  const file = resolve(import.meta.dirname, '../../amplify/modules/generic/storage/config.ts')
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const rules: Record<string, StorageRule[]> = {}

  // `allow.<strategy>[(arg)].to([...actions])`
  const readRule = (call: ts.CallExpression): StorageRule | null => {
    if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'to') return null
    const actions = (call.arguments[0] as ts.ArrayLiteralExpression).elements.map(e => (e as ts.StringLiteral).text)
    const subject = call.expression.expression
    if (ts.isPropertyAccessExpression(subject)) return {strategy: subject.name.text, arg: '', actions} // allow.guest
    if (ts.isCallExpression(subject) && ts.isPropertyAccessExpression(subject.expression)) {
      return {strategy: subject.expression.name.text, arg: subject.arguments[0]?.getText(source) ?? '', actions}
    }
    return null
  }

  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) && ts.isArrayLiteralExpression(node.initializer)) {
      rules[node.name.text] = node.initializer.elements
        .map(e => (ts.isCallExpression(e) ? readRule(e) : null))
        .filter((r): r is StorageRule => !!r)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return rules
}

const rules = readStorageRules()
const WRITES = ['write', 'delete']
const writers = (path: string) => rules[path]!.filter(r => r.actions.some(a => WRITES.includes(a)))

describe('storage rules (amplify/modules/generic/storage/config.ts)', () => {
  it('has a per-user rule for every member-owned prefix', () => {
    for (const prefix of MEMBER_OWNED_PREFIXES) {
      expect(rules[memberOwnedStoragePath(prefix)], prefix).toBeDefined()
    }
  })

  it.each(MEMBER_OWNED_PREFIXES.map(memberOwnedStoragePath))('%s: only the owner (entity identity) and Admin can write or delete', path => {
    const strategies = writers(path).map(r => `${r.strategy}(${r.arg})`).sort()
    expect(strategies).toEqual(["entity('identity')", "groups(['Admin'])"].sort())
    // Everybody can read (the files are public through the CDN).
    const readers = rules[path]!.filter(r => r.actions.includes('read')).map(r => r.strategy)
    expect(readers).toEqual(expect.arrayContaining(['guest', 'authenticated']))
  })

  it('has no broad rule that lets any signed-in user or group member write anywhere but their own folder', () => {
    for (const [path, list] of Object.entries(rules)) {
      for (const rule of list) {
        if (!rule.actions.some(a => WRITES.includes(a))) continue
        if (rule.strategy === 'entity') continue
        // Only staff groups, spelled out, may write a shared path; guest, authenticated and the all-members group never.
        expect(['groups'], `${path}: ${rule.strategy}`).toContain(rule.strategy)
        expect(rule.arg, `${path}: ${rule.arg}`).toMatch(/^\[('(Admin|Moderator)'(, )?)+\]$/)
      }
    }
  })

  it('no longer has a `public/*` catch-all (it let any signed-in user overwrite another member\'s tip image)', () => {
    expect(Object.keys(rules)).not.toContain('public/*')
  })

  it('keeps the staff-only originals and the Lambda-only resized variants', () => {
    expect(rules['featured/originals/*']!.map(r => r.strategy)).toEqual(['groups'])
    expect(writers('featured/resized/*')).toEqual([])
    expect(writers('screenshots/*').map(r => r.arg)).toEqual(["['Admin']"])
  })
})

describe('grantMembersOwnFolders (group roles)', () => {
  const build = () => {
    const stack = new Stack(new App(), 'Test')
    const bucket = new Bucket(stack, 'Drive')
    const roles = ['User', 'Moderator'].map(name => new Role(stack, `${name}Role`, {assumedBy: new ServicePrincipal('cognito-identity.amazonaws.com')}))
    grantMembersOwnFolders(bucket, roles)
    return Template.fromStack(stack)
  }

  it('lets group members put and delete only below their own identity id', () => {
    const policies = Object.values(build().findResources('AWS::IAM::Policy'))
    expect(policies).toHaveLength(1)
    const statements = policies[0]!.Properties.PolicyDocument.Statement as Array<{Action: string[]; Effect: string; Resource: unknown}>
    expect(statements).toHaveLength(1)
    expect(statements[0]!.Effect).toBe('Allow')
    expect(statements[0]!.Action.slice().sort()).toEqual(['s3:DeleteObject', 's3:PutObject'])

    // Every resource ends in `<prefix><identity id variable>/*`, never in a bare wildcard.
    const rendered = JSON.stringify(statements[0]!.Resource)
    for (const prefix of MEMBER_OWNED_PREFIXES) expect(rendered).toContain(`/${prefix}${IDENTITY_ID_VARIABLE}/*`)
    expect(IDENTITY_ID_VARIABLE).toBe('${cognito-identity.amazonaws.com:sub}')
    expect(rendered).not.toMatch(/\/(profile-pics|public)\/\*/)
  })

  it('attaches the policy to every given group role', () => {
    const roles = Object.values(build().findResources('AWS::IAM::Policy'))[0]!.Properties.Roles as unknown[]
    expect(roles).toHaveLength(2)
  })

  it('does nothing without roles', () => {
    expect(grantMembersOwnFolders(new Bucket(new Stack(new App(), 'Empty'), 'Drive'), [])).toBeUndefined()
  })
})
