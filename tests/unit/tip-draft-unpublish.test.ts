import {describe, expect, it, vi} from 'vitest'
import {TipDraft} from '@/modules/tips/drafts/TipDraft'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))

/** A tip draft over a fake client: `unpublishTip` answers `answer`, `Tip.get` returns the row the Lambda would have written. */
function setup(answer: Record<string, unknown>) {
    let offline = false
    const unpublishTip = vi.fn(async () => {
        offline = !answer.error
        return {data: answer}
    })
    const live = {id: 't1', title: 'Foam', content: 'Text', published: true, owner: 'o1'}
    const models = {
        Tip: {
            get: vi.fn(async () => ({data: offline ? {...live, published: false, unpublishedReason: 'spam', unpublishedNote: 'ad'} : live})),
            update: vi.fn(),
        },
        Draft: {get: vi.fn(async () => ({data: null}))},
    }
    const entity = new TipDraft({
        client: {models, mutations: {unpublishTip}},
        removeFiles: async () => undefined,
        currentUserId: () => 'mod-1',
        t: key => key,
    })
    return {entity, unpublishTip, models}
}

describe('TipDraft.unpublish', () => {
    it('goes through the feedback Lambda with the reason and note, and shows the banner fields it wrote', async () => {
        const {entity, unpublishTip, models} = setup({id: 't1'})
        await entity.load('t1')
        await entity.unpublish({reason: 'spam', note: ' ad '})

        expect(unpublishTip).toHaveBeenCalledWith({tipId: 't1', reason: 'spam', note: 'ad'})
        expect(models.Tip.update).not.toHaveBeenCalled()
        expect(entity.live.value).toMatchObject({published: false, unpublishedReason: 'spam', unpublishedNote: 'ad'})
    })

    it('sends no reason for an owner, and ignores a reason that is not one of ours', async () => {
        const {entity, unpublishTip} = setup({id: 't1'})
        await entity.load('t1')
        await entity.unpublish({reason: 'because'})
        expect(unpublishTip).toHaveBeenCalledWith({tipId: 't1', reason: undefined, note: undefined})
    })

    it('throws on a refusal and the tip stays live', async () => {
        const {entity} = setup({error: 'INVALID_INPUT'})
        await entity.load('t1')
        await expect(entity.unpublish()).rejects.toThrow('INVALID_INPUT')
        expect(entity.isPublished.value).toBe(true)
    })
})
