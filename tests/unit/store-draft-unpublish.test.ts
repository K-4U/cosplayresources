import {describe, expect, it, vi} from 'vitest'
import {StoreDraft} from '@/modules/stores/drafts/StoreDraft'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))

/** A store draft over a fake client: `unpublishStore` answers `answer`, `Store.get` returns the row the Lambda would have written. */
function setup(answer: Record<string, unknown>) {
    let offline = false
    const unpublishStore = vi.fn(async () => {
        offline = !answer.error
        return {data: answer}
    })
    const audit = vi.fn(async () => undefined)
    const live = {id: 's1', name: 'Shop', published: true, owner: 'o1', tagIds: ['t'], paymentMethods: ['ideal'], url: 'https://shop.example'}
    const models = {
        Store: {
            get: vi.fn(async () => ({data: offline ? {...live, published: false, unpublishedReason: 'scam', unpublishedNote: 'fake'} : live})),
            update: vi.fn(),
        },
        Draft: {get: vi.fn(async () => ({data: null}))},
    }
    const entity = new StoreDraft({
        client: {models, mutations: {unpublishStore}},
        removeFiles: async () => undefined,
        currentUserId: () => 'mod-1',
        t: key => key,
        audit,
    })
    return {entity, unpublishStore, audit, models}
}

describe('StoreDraft.unpublish', () => {
    it('goes through the store-reports Lambda with the reason and note, and shows the banner fields it wrote', async () => {
        const {entity, unpublishStore, models} = setup({id: 's1'})
        await entity.load('s1')
        await entity.unpublish({reason: 'scam', note: ' fake '})

        expect(unpublishStore).toHaveBeenCalledWith({storeId: 's1', reason: 'scam', note: 'fake'}, {authMode: 'userPool'})
        expect(models.Store.update).not.toHaveBeenCalled()
        expect(entity.live.value).toMatchObject({published: false, unpublishedReason: 'scam', unpublishedNote: 'fake'})
    })

    it('sends no reason for an owner, and leaves the audit row to the Lambda', async () => {
        const {entity, unpublishStore, audit} = setup({id: 's1'})
        await entity.load('s1')
        await entity.unpublish()
        expect(unpublishStore).toHaveBeenCalledWith({storeId: 's1', reason: undefined, note: undefined}, {authMode: 'userPool'})
        expect(audit).not.toHaveBeenCalled()
    })

    it('ignores a reason that is not one of ours', async () => {
        const {entity, unpublishStore} = setup({id: 's1'})
        await entity.load('s1')
        await entity.unpublish({reason: 'because'})
        expect(unpublishStore).toHaveBeenCalledWith({storeId: 's1', reason: undefined, note: undefined}, {authMode: 'userPool'})
    })

    it('throws on a refusal, so the editor shows its "could not unpublish" toast, and the store stays live', async () => {
        const {entity} = setup({error: 'INVALID_INPUT'})
        await entity.load('s1')
        await expect(entity.unpublish()).rejects.toThrow('INVALID_INPUT')
        expect(entity.isPublished.value).toBe(true)
    })
})
