import {effectScope, nextTick, ref} from 'vue'
import {describe, expect, it, vi} from 'vitest'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn()}))

import {useResourceList} from '@/composables/useResourceList'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return {promise, resolve}
}

async function settle() {
  for (let i = 0; i < 5; i++) await nextTick()
}

describe('useResourceList', () => {
  // The favourites quick filter showed "0 stores": the filter changed while the first page was still in flight,
  // the old answer filled the list and the new filter was never fetched.
  it('shows the answer for the newest filter when the filter changes while a page is in flight', async () => {
    const filter = ref<{name: string}>({name: 'a'})
    const calls: Array<{name: string, answer: ReturnType<typeof deferred<{data: string[]}>>}> = []
    const scope = effectScope()
    const list = scope.run(() => useResourceList<string>({
      filterPayload: filter,
      fetchPage: () => {
        const answer = deferred<{data: string[]}>()
        calls.push({name: filter.value.name, answer})
        return answer.promise
      },
    }))!

    expect(calls.map(c => c.name)).toEqual(['a'])

    filter.value = {name: 'b'}
    await settle()
    expect(calls.map(c => c.name)).toEqual(['a', 'b'])

    // The old answer arrives after the new filter was asked for: it must be dropped.
    calls[0]!.answer.resolve({data: ['old']})
    await settle()
    expect(list.items.value).toEqual([])

    calls[1]!.answer.resolve({data: ['new']})
    await settle()
    expect(list.items.value).toEqual(['new'])
    expect(list.hasLoadedOnce.value).toBe(true)
    scope.stop()
  })

  it('also drops the old answer when the new one arrives first', async () => {
    const filter = ref<{name: string}>({name: 'a'})
    const calls: Array<ReturnType<typeof deferred<{data: string[]}>>> = []
    const scope = effectScope()
    const list = scope.run(() => useResourceList<string>({
      filterPayload: filter,
      fetchPage: () => {
        const answer = deferred<{data: string[]}>()
        calls.push(answer)
        return answer.promise
      },
    }))!

    filter.value = {name: 'b'}
    await settle()

    calls[1]!.resolve({data: ['new']})
    await settle()
    calls[0]!.resolve({data: ['old']})
    await settle()

    expect(list.items.value).toEqual(['new'])
    scope.stop()
  })
})
