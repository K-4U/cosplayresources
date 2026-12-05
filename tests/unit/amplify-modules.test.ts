import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs'
import {basename, dirname, join, relative, resolve} from 'node:path'
import {describe, expect, it} from 'vitest'

/**
 * Backend module wiring, read from the SOURCE (nothing from `amplify/` is imported, so no CDK and no AWS needed).
 *
 * `amplify/backend.ts` imports ONE `index.ts` per module (`amplify/modules/<module>/index.ts`, `export const <module>Modules:
 * AmplifyModule[] = [...]`) and builds everything from those lists. So a resource that is defined but not listed in an index
 * would silently never be deployed; this fails instead. The AmplifyModule `name` is the key in `defineBackend` and part of
 * every construct id, so two modules with the same name would overwrite each other.
 */

const AMPLIFY = resolve(import.meta.dirname, '../../amplify')

const DEFINERS = /\bdefine(?:Function|Auth|Storage|Data)\(/

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (entry === 'node_modules') return []
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return path.endsWith('.ts') && !path.endsWith('.test.ts') && !path.endsWith('.d.ts') ? [path] : []
  })
}

const read = (file: string) => stripComments(readFileSync(file, 'utf8'))
const rel = (file: string) => relative(AMPLIFY, file)

/** `export const x = defineModule({ name: 'x', ...` of one resource file. */
function definedModules(file: string): {exportName: string; name: string}[] {
  return [...read(file).matchAll(/export\s+const\s+(\w+)\s*=\s*defineModule\(\s*\{[\s\S]*?\bname:\s*'([^']+)'/g)]
    .map((m) => ({exportName: m[1]!, name: m[2]!}))
}

const files = sourceFiles(AMPLIFY).filter((f) => basename(f) !== 'AmplifyModule.ts')

/** Every `resource.ts` that owns an Amplify resource: it calls a `define...` itself or sits next to the `fn.ts` that does. */
const resourceFiles = [...new Set(
  files.filter((f) => DEFINERS.test(read(f)))
    .map((f) => (basename(f) === 'resource.ts' ? f : join(dirname(f), 'resource.ts'))),
)].sort()

/** The module folders' index files: `amplify/modules/<module>/index.ts`. */
const MODULES = join(AMPLIFY, 'modules')
const indexFiles = readdirSync(MODULES, {withFileTypes: true})
  .filter((d) => d.isDirectory() && existsSync(join(MODULES, d.name, 'index.ts')))
  .map((d) => join(MODULES, d.name, 'index.ts'))
  .sort()

interface Listed {
  index: string
  listName: string
  /** The `name` of each listed AmplifyModule, with the resource file it was imported from. */
  modules: {identifier: string; name: string | undefined; from: string}[]
}

/** Resolves an import path of an index to the file it points at (`.ts` or a folder's `index.ts`). */
function resolveImport(fromFile: string, specifier: string): string | undefined {
  const base = resolve(dirname(fromFile), specifier)
  return [`${base}.ts`, join(base, 'index.ts')].find((candidate) => existsSync(candidate))
}

function readIndex(index: string): Listed {
  const source = read(index)
  const list = source.match(/export\s+const\s+(\w+Modules)\s*:\s*AmplifyModule\[\]\s*=\s*\[([\s\S]*?)\]/)
  const imports = new Map<string, string>()
  for (const m of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']*)'/g)) {
    for (const part of m[1]!.split(',')) {
      const identifier = part.trim().split(/\s+as\s+/).pop()!.trim()
      if (identifier) imports.set(identifier, m[2]!)
    }
  }
  const identifiers = (list?.[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return {
    index,
    listName: list?.[1] ?? '',
    modules: identifiers.map((identifier) => {
      const specifier = imports.get(identifier)
      const from = specifier ? resolveImport(index, specifier) : undefined
      const name = from ? definedModules(from).find((d) => d.exportName === identifier)?.name : undefined
      return {identifier, name, from: from ? rel(from) : `(no import for ${identifier})`}
    }),
  }
}

const listed = indexFiles.map(readIndex)
const listedNames = listed.flatMap((l) => l.modules.map((m) => m.name))

describe('amplify module indexes', () => {
  it('finds the resources and the indexes (guard against a broken reader)', () => {
    expect(resourceFiles.length).toBeGreaterThan(20)
    expect(indexFiles.map(rel)).toEqual(expect.arrayContaining(['modules/users/index.ts', 'modules/stores/index.ts', 'modules/generic/index.ts']))
  })

  it('every resource.ts that calls defineFunction / defineAuth / defineStorage / defineData defines an AmplifyModule', () => {
    const without = resourceFiles.filter((f) => !existsSync(f) || definedModules(f).length === 0).map(rel)
    expect(without, 'wrap the resource in defineModule({name, resource, postInit?}) in resource.ts').toEqual([])
  })

  it('every index exports one `<module>Modules` list and every entry resolves to a defineModule', () => {
    const problems = listed.flatMap((l) => [
      ...(l.listName ? [] : [`${rel(l.index)}: no \`export const <module>Modules: AmplifyModule[] = [...]\``]),
      ...l.modules.filter((m) => !m.name).map((m) => `${rel(l.index)}: ${m.identifier} (${m.from}) is not an exported defineModule`),
    ])
    expect(problems).toEqual([])
  })

  it('every defined AmplifyModule is listed in a module index (otherwise it is never deployed)', () => {
    const defined = resourceFiles.flatMap((f) => definedModules(f).map((d) => ({...d, file: rel(f)})))
    const forgotten = defined.filter((d) => !listedNames.includes(d.name)).map((d) => `${d.file} (${d.name})`)
    expect(forgotten, 'list it in the index.ts of its module').toEqual([])
  })

  it('no index lists something that is not a resource of the amplify folder', () => {
    const defined = new Set(resourceFiles.flatMap((f) => definedModules(f).map((d) => d.name)))
    expect(listedNames.filter((name) => name && !defined.has(name))).toEqual([])
  })

  it('no two AmplifyModules share a name, and nothing is listed twice', () => {
    const defined = resourceFiles.flatMap((f) => definedModules(f).map((d) => d.name))
    const duplicates = (names: (string | undefined)[]) => names.filter((n, i) => names.indexOf(n) !== i)
    expect(duplicates(defined), 'a name is the key in defineBackend and part of the construct ids').toEqual([])
    expect(duplicates(listedNames)).toEqual([])
  })

  it('backend.ts imports every module index and spreads its list', () => {
    const backend = read(join(AMPLIFY, 'backend.ts'))
    const problems = listed.flatMap((l) => {
      const folder = basename(dirname(l.index))
      const imported = new RegExp(`import\\s*\\{[^}]*\\b${l.listName}\\b[^}]*\\}\\s*from\\s*'\\./modules/${folder}(?:/index)?'`).test(backend)
      const spread = new RegExp(`\\.\\.\\.${l.listName}\\b`).test(backend)
      return [...(imported ? [] : [`${folder}: backend.ts does not import ${l.listName} from './modules/${folder}'`]),
        ...(spread ? [] : [`${folder}: backend.ts does not spread ...${l.listName} into modules`])]
    })
    expect(problems).toEqual([])
  })

  it('defineAuth / defineStorage / defineData are called ONLY from the paths Amplify requires', () => {
    // Amplify's import-path check throws unless the call site is `amplify/<auth|storage|data>/resource.ts`.
    const required: Record<string, string> = {defineAuth: 'auth/resource.ts', defineStorage: 'storage/resource.ts', defineData: 'data/resource.ts'}
    const problems = Object.entries(required).flatMap(([definer, path]) => {
      const callers = files.filter((f) => new RegExp(`\\b${definer}\\(`).test(read(f))).map(rel)
      return callers.length === 1 && callers[0] === path ? [] : [`${definer} must be called once, from amplify/${path} (found: ${callers.join(', ') || 'nowhere'})`]
    })
    expect(problems).toEqual([])
  })

  it('backend.ts has no hand-written module list any more', () => {
    const backend = read(join(AMPLIFY, 'backend.ts'))
    expect(backend).not.toMatch(/resource'/) // every module comes through an index
    expect(backend).not.toMatch(/\/functions\//)
  })
})
