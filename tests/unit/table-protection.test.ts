import {readdirSync, readFileSync, statSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {describe, expect, it} from 'vitest'

/** A deploy must never delete a table (a replacement drops its rows): every table is protected and retained. Read from SOURCE, no CDK. */

const AMPLIFY = resolve(import.meta.dirname, '../../amplify')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (entry === 'node_modules') return []
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return path.endsWith('.ts') && !path.endsWith('.test.ts') && !path.endsWith('.d.ts') ? [path] : []
  })
}

const files = sourceFiles(AMPLIFY).map((path) => ({path, source: readFileSync(path, 'utf8')}))

describe('DynamoDB tables are protected', () => {
  it('never uses RemovalPolicy.DESTROY', () => {
    expect(files.filter(({source}) => /RemovalPolicy\.DESTROY/.test(source)).map(({path}) => path)).toEqual([])
  })

  it('gives every plain CDK table deletion protection and RETAIN', () => {
    const unprotected = files.flatMap(({path, source}) =>
        [...source.matchAll(/new Table\(([\s\S]*?)\n\s*\}\)/g)]
            .filter(([, body]) => !/deletionProtection:\s*true/.test(body) || !/RemovalPolicy\.RETAIN/.test(body))
            .map(() => path))
    expect(unprotected).toEqual([])
  })

  it('protects every Amplify model table in backend.ts', () => {
    const backend = files.find(({path}) => path.endsWith('amplify/backend.ts'))!.source
    expect(backend).toMatch(/amplifyDynamoDbTables/)
    expect(backend).toMatch(/deletionProtectionEnabled = true/)
    expect(backend).toMatch(/applyRemovalPolicy\(RemovalPolicy\.RETAIN\)/)
  })
})
