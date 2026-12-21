import {readonly, ref} from 'vue'

const failed = ref(false)

/** True when a bug report could not be delivered (or Sentry did not start), so the footer offers another way to report it. */
export const bugReportFailed = readonly(failed)

interface SendingClient {
    on(hook: 'afterSendEvent', callback: (event: {type?: string}, response: {statusCode?: number}) => void): unknown
}

/** Follows the last bug report. Other events say nothing: an ad blocker stops those while a report still arrives (sentryTransport.ts). */
export function watchBugReports(client: SendingClient | undefined) {
    client?.on('afterSendEvent', (event, response) => {
        if (event.type !== 'feedback') return
        const status = response?.statusCode ?? 0
        failed.value = status < 200 || status >= 300
    })
}

export function markBugReportFailed() {
    failed.value = true
}
