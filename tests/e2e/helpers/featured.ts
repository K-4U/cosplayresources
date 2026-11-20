import {deflateSync} from 'node:zlib'
import type {Page} from '@playwright/test'

type Rgb = [number, number, number]

const crcTable = (() => {
  const table: number[] = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** Solid-colour PNG, generated without dependencies (used for CDN image stubs and for upload tests). */
export function makePng(width: number, height: number, [r, g, b]: Rgb = [181, 80, 47]): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // RGB
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = r
    row[2 + x * 3] = g
    row[3 + x * 3] = b
  }
  const raw = Buffer.concat(Array.from({length: height}, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const STUB_IMAGE = makePng(4, 3)

/**
 * The CDN host is not part of the mock, so the resized variants are served from a generated image.
 * `fail: true` answers 404 instead (the carousel drops slides whose image fails to load).
 */
export async function routeFeaturedImages(page: Page, options: {fail?: boolean} = {}) {
  await page.route('**/featured/resized/**', (route) =>
    options.fail
      ? route.fulfill({status: 404, body: 'not found'})
      : route.fulfill({status: 200, contentType: 'image/png', body: STUB_IMAGE}),
  )
}

/** A valid upload (the form requires an image of at least 1200 px width). */
export const validUpload = (name = 'photo.png') => ({name, mimeType: 'image/png', buffer: makePng(1200, 8)})
export const tooNarrowUpload = (name = 'narrow.png') => ({name, mimeType: 'image/png', buffer: makePng(600, 8)})
export const notAnImageUpload = (name = 'notes.txt') => ({name, mimeType: 'text/plain', buffer: Buffer.from('hello')})

export type SeedEntry = Record<string, unknown>

/** A ready entry; override any field. */
export function makeEntry(id: string, overrides: SeedEntry = {}): SeedEntry {
  return {
    id,
    imageVersion: 'v1',
    imageWidth: 1600,
    imageHeight: 1200,
    altText: `Alt text of ${id}`,
    character: `Character ${id}`,
    active: true,
    sortOrder: 0,
    cosplayer: {name: `Cosplayer ${id}`},
    createdAt: '2026-02-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
    ...overrides,
  }
}

/** Replaces the seeded FeaturedCosplay records (call before the first `page.goto`). */
export async function seedFeatured(page: Page, entries: SeedEntry[]) {
  await page.addInitScript((records) => {
    window.__E2E_MOCK_SEED__ = {recordsByModel: {FeaturedCosplay: records as never}}
  }, entries)
}

/** Makes `Math.random()` return `value`, so the carousel's random start slide is `floor(value * count)`. */
export async function fixRandom(page: Page, value: number) {
  await page.addInitScript((fixed) => {
    Math.random = () => fixed
  }, value)
}

/** Stand-in for the resize Lambda; see `window.__E2E_MOCK__`. */
export async function simulateProcessed(page: Page, id: string) {
  await page.evaluate((entryId) => window.__E2E_MOCK__!.simulateFeaturedProcessed(entryId), id)
}

export async function simulateFailed(page: Page, id: string, reason: 'notAnImage' | 'tooSmall' | 'corrupt' | 'error' = 'error') {
  await page.evaluate(({entryId, why}) => window.__E2E_MOCK__!.simulateFeaturedFailed(entryId, why), {entryId: id, why: reason})
}

export function mockFeaturedRecords(page: Page): Promise<Record<string, any>[]> {
  return page.evaluate(() => window.__E2E_MOCK__!.getState().data.recordsByModel.FeaturedCosplay as Record<string, any>[])
}
