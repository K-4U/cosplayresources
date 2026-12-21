import {afterAll, expect, it, vi} from 'vitest'
import {BUG_REPORT_RELAY_PATH} from '@amplify/modules/generic/shared/config'
import {makeRelayingTransport} from '@/plugins/sentryTransport'

const DIRECT = 'https://o1.ingest.de.sentry.io/api/42/envelope/'
type Envelope = Parameters<ReturnType<typeof makeRelayingTransport>['send']>[0]

const envelope = (type: string, attachment?: Uint8Array) => [
  {event_id: '1'},
  [[{type}, {message: 'hi'}], ...(attachment ? [[{type: 'attachment', length: attachment.length, filename: 'a.png'}, attachment]] : [])],
] as unknown as Envelope

// One stub for the whole file: Sentry keeps the `fetch` it finds first. Each test sets `answer`.
let answer: (url: string, init: RequestInit) => Response
vi.stubGlobal('fetch', async (url: string, init: RequestInit) => answer(url, init))
afterAll(() => { vi.unstubAllGlobals() })

/** Direct requests are blocked unless said otherwise; the relay answers `relayStatus`. */
function setup(relayStatus = 202, directBlocked = true) {
  const relayed: RequestInit[] = []
  answer = (url, init) => {
    if (url === DIRECT) {
      if (directBlocked) throw new TypeError('Failed to fetch')
      return new Response('{}')
    }
    expect(url).toBe(BUG_REPORT_RELAY_PATH)
    relayed.push(init)
    return new Response(null, {status: relayStatus})
  }
  return {relayed, transport: makeRelayingTransport({url: DIRECT, recordDroppedEvent: () => {}})}
}

it('does not use the relay when Sentry can be reached', async () => {
  const {relayed, transport} = setup(202, false)
  expect((await transport.send(envelope('feedback'))).statusCode).toBe(200)
  expect(relayed).toHaveLength(0)
})

it('relays a blocked bug report, screenshot bytes intact', async () => {
  const {relayed, transport} = setup()
  const png = new Uint8Array([0x89, 0x50, 0xff, 0x00])
  expect((await transport.send(envelope('feedback', png))).statusCode).toBe(202)
  expect(relayed[0]!.headers).toEqual({'content-type': 'application/octet-stream'})
  expect(Buffer.from(relayed[0]!.body as Uint8Array).includes(Buffer.from(png))).toBe(true)
})

it('drops a screenshot that is too big for the relay, not the report', async () => {
  const {relayed, transport} = setup()
  await transport.send(envelope('feedback', new Uint8Array(4_000_001)))
  const body = String(relayed[0]!.body)
  expect(body).toContain('"message":"hi"')
  expect(body).not.toContain('attachment')
})

it('keeps blocked telemetry blocked', async () => {
  const {relayed, transport} = setup()
  await expect(transport.send(envelope('transaction'))).rejects.toThrow()
  expect(relayed).toHaveLength(0)
})

it('does not take the index.html fallback (200) for a delivered report', async () => {
  const {transport} = setup(200)
  expect((await transport.send(envelope('feedback'))).statusCode).toBe(502)
})
