import {readdirSync, readFileSync} from 'node:fs'
import {join, relative, resolve} from 'node:path'
import {describe, expect, it} from 'vitest'

/**
 * The shape of a Lambda README (see "Anatomy of a Lambda" in amplify/README.md): it starts with "Called by" and "Sending data to", each a
 * sublist, and its IAM table lists exactly one action per row, written in full.
 */

const MODULES = resolve(import.meta.dirname, '../../amplify/modules')
const ACTION = /`(?:[a-z0-9-]+:)?[A-Z][A-Za-z]*\*?`/g
const FULL_ACTION = /`[a-z0-9-]+:(?:[A-Z][A-Za-z]*\*?|\*)`/

const readmes = readdirSync(MODULES, {recursive: true, encoding: 'utf8'})
  .filter((path) => path.endsWith('README.md') && !/node_modules|(^|\/)\./.test(path))
  .map((path) => join(MODULES, path))

/** The first cell of every row in the tables headed "IAM action". */
function iamActionCells(markdown: string): string[] {
  const cells: string[] = []
  let inTable = false
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|')) inTable = false
    else if (/^\|\s*IAM action/i.test(line)) inTable = true
    else if (inTable && !/^\|[\s:|-]+$/.test(line)) cells.push(line.split('|')[1]!.trim())
  }
  return cells
}

describe('IAM tables in the Lambda READMEs', () => {
  it('are found', () => {
    expect(readmes.flatMap((file) => iamActionCells(readFileSync(file, 'utf8'))).length).toBeGreaterThan(50)
  })

  it.each(readmes.map((file) => [relative(MODULES, file), file]))('%s has one action per row', (_name, file) => {
    const wrong = iamActionCells(readFileSync(file, 'utf8'))
      .filter((cell) => cell.match(ACTION)?.length !== 1 || !FULL_ACTION.test(cell))
    expect(wrong).toEqual([])
  })
})

describe('the intro of the Lambda READMEs', () => {
  it.each(readmes.map((file) => [relative(MODULES, file), file]))('%s lists its callers and destinations as sublists', (_name, file) => {
    const markdown = readFileSync(file, 'utf8')
    expect(markdown).toMatch(/^# .+\n\n- \*\*Called by\*\*\n(?: {2}- .+\n)+- \*\*Sending data to\*\*\n(?: {2}- .+\n)+/)
    expect(markdown).not.toMatch(/also sending data to/i)
  })
})
