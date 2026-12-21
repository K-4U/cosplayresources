import {makeFetchTransport} from '@sentry/vue'
import {BUG_REPORT_RELAY_PATH} from '@amplify/modules/generic/shared/config'

type FetchTransportOptions = Parameters<typeof makeFetchTransport>[0]
type Transport = ReturnType<typeof makeFetchTransport>
type Envelope = Parameters<Transport['send']>[0]

/** A Lambda takes 6 MB, and binary grows by a third on the way in. */
const MAX_ATTACHMENT_BYTES = 4_000_000

const itemType = (item: Envelope[1][number]) => (item[0] as {type?: string}).type

/** The report without its screenshot when that is too big for the relay: the text matters more. */
function fitRelay(envelope: Envelope): Envelope {
    const [headers, items] = envelope
    const isAttachment = (item: Envelope[1][number]) => itemType(item) === 'attachment'
    const bytes = items.filter(isAttachment).reduce((sum, item) => sum + ((item[1] as {length?: number}).length ?? 0), 0)
    return bytes <= MAX_ATTACHMENT_BYTES ? envelope : [headers, items.filter(item => !isAttachment(item))] as Envelope
}

/** The relay answers 202. A 200 is the site's own index.html, so the report did not arrive. */
const relayFetch: typeof fetch = async (input, init) => {
    const response = await fetch(input, init)
    return response.status === 200 ? new Response(null, {status: 502}) : response
}

/**
 * Sends to Sentry directly, and a bug report that is blocked on the way (ad blocker) once more through our own domain
 * (`amplify/modules/generic/bug-report-relay`). Only what a person chose to send: errors and performance data that a
 * visitor blocks stay blocked.
 */
export function makeRelayingTransport(options: FetchTransportOptions): Transport {
    const direct = makeFetchTransport(options)
    const relay = makeFetchTransport({
        ...options,
        url: BUG_REPORT_RELAY_PATH,
        headers: {'content-type': 'application/octet-stream'}, // binary, or a screenshot arrives damaged
    }, relayFetch)
    return {
        flush: async timeout => (await Promise.all([direct.flush(timeout), relay.flush(timeout)])).every(Boolean),
        async send(envelope) {
            try {
                return await direct.send(envelope)
            } catch (error) {
                if (!envelope[1].some(item => itemType(item) === 'feedback')) throw error
                return relay.send(fitRelay(envelope))
            }
        },
    }
}
