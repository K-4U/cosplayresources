import {expect, it} from 'vitest'
import {bugReportFailed, watchBugReports} from '@/plugins/sentryReachability'

it('follows whether the last bug report was delivered', () => {
  let sent: (event: {type?: string}, response: {statusCode?: number}) => void = () => {}
  watchBugReports({on: (_hook, callback) => { sent = callback }})

  sent({type: 'transaction'}, {}) // blocked telemetry says nothing about bug reports
  expect(bugReportFailed.value).toBe(false)

  sent({type: 'feedback'}, {}) // no answer at all
  expect(bugReportFailed.value).toBe(true)

  sent({type: 'feedback'}, {statusCode: 202})
  expect(bugReportFailed.value).toBe(false)

  sent({type: 'feedback'}, {statusCode: 502})
  expect(bugReportFailed.value).toBe(true)
})
