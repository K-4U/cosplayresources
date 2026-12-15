import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import type {ConfirmRequest} from '@/composables/useActionConfirm'
import type {PageActionDefinition} from '@/composables/usePageActions'
import type {DraftSession} from '@/drafts/useDraftSession'

const mocks = vi.hoisted(() => ({
  actions: null as (() => PageActionDefinition[]) | null,
  ask: vi.fn(),
}))

vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (key: string) => key})}))
vi.mock('@/composables/usePageActions', () => ({usePageActions: (actions: () => PageActionDefinition[]) => { mocks.actions = actions }}))
vi.mock('@/composables/useActionConfirm', () => ({useActionConfirm: () => ({ask: mocks.ask})}))

import {useDraftPageActions} from '@/drafts/useDraftPageActions'

function setup(publish = vi.fn(async () => {})) {
  const entity = {
    type: {itemKey: 'item'},
    phase: ref('ready'),
    busy: ref<string | null>(null),
    canPublish: ref(true),
    saveState: ref('saved'),
    isPublished: ref(false),
    hasDraftRow: ref(true),
    isDirty: ref(false),
    hasUnpublishedChanges: ref(true),
    live: ref(null),
  }
  const reason = ref(false)
  const session = {entity} as unknown as DraftSession
  const api = useDraftPageActions({
    session, publish, saveDraft: vi.fn(), unpublish: vi.fn(), discard: vi.fn(), back: vi.fn(),
    unpublishNeedsReason: () => reason.value,
  })
  const action = (id: string) => mocks.actions!().find((item) => item.id === id)!
  const confirmation = () => mocks.ask.mock.lastCall![0] as ConfirmRequest
  return {api, entity, publish, reason, action, confirmation}
}

beforeEach(() => {
  mocks.ask.mockReset()
  mocks.actions = null
})

describe('draft publish actions', () => {
  it('uses the same confirmation and validation callback for button and global action', async () => {
    const {api, publish, action, confirmation} = setup()
    api.requestPublish()
    expect(confirmation()).toMatchObject({message: 'actions.publish.confirm', confirmLabel: 'drafts.publish.label'})
    expect(publish).not.toHaveBeenCalled()
    await confirmation().onConfirm()
    expect(publish).toHaveBeenCalledTimes(1)

    action('draft.publish').run()
    await confirmation().onConfirm()
    expect(publish).toHaveBeenCalledTimes(2)
  })

  it('blocks duplicate attempts throughout asynchronous validation and publishing', async () => {
    let finish!: () => void
    const publish = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    const {api, action, confirmation} = setup(publish)
    api.requestPublish()
    const pending = confirmation().onConfirm()
    expect(api.publishing.value).toBe(true)
    expect(api.canPublish.value).toBe(false)
    expect(action('draft.publish').enabled!()).toBe(false)
    api.requestPublish()
    action('draft.publish').run()
    expect(mocks.ask).toHaveBeenCalledTimes(1)
    finish()
    await pending
    expect(api.publishing.value).toBe(false)
    expect(api.canPublish.value).toBe(true)
  })

  it('rechecks state on confirmation and preserves the store unpublish reason requirement', async () => {
    const {api, entity, publish, reason, action, confirmation} = setup()
    entity.isPublished.value = true
    api.requestPublish()
    expect(confirmation().message).toBe('actions.publish.changesConfirm')
    entity.saveState.value = 'error'
    await confirmation().onConfirm()
    expect(publish).not.toHaveBeenCalled()
    expect(api.canPublish.value).toBe(false)
    entity.saveState.value = 'saved'
    entity.busy.value = 'discard'
    expect(api.canPublish.value).toBe(false)
    reason.value = true
    entity.busy.value = null
    expect(action('draft.unpublish').enabled!()).toBe(false)
    expect(action('draft.unpublish').disabledReasonKey!()).toBe('actions.reasons.unpublishNeedsReason')
  })
})
