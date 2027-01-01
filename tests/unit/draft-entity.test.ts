import {beforeEach, describe, expect, it, vi} from 'vitest'
import {DraftEntity} from '@/drafts/DraftEntity'
import type {DraftDeps, DraftType, LiveRecord} from '@/drafts/types'
import {z} from 'zod'
import {captureHandledError, trackEvent} from '@/plugins/sentry'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))

/** A tiny entity: shows that a new draftable thing is just one subclass. */
interface NotePayload {
    title: string
    body: string
}

interface NoteLive extends LiveRecord {
    title?: string | null
    body?: string | null
}

const NOTE_TYPE: DraftType<NotePayload> = {
    entityType: 'Note',
    subject: 'Note',
    icon: 'mdi:note',
    labelKey: 'notes',
    itemKey: 'note',
    editPath: id => `/notes/${id}/edit`,
    viewPath: id => `/notes/${id}`,
    titleOf: p => p.title,
    createEntity: async deps => new NoteDraft(deps),
}

class NoteDraft extends DraftEntity<NotePayload, NoteLive> {
    constructor(deps: DraftDeps) {
        super(NOTE_TYPE, deps)
    }

    protected emptyPayload() {
        return {title: '', body: ''}
    }

    protected fromLive(live: NoteLive) {
        return {title: live.title ?? '', body: live.body ?? ''}
    }

    protected toLiveInput(payload: NotePayload) {
        return {title: payload.title.trim(), body: payload.body}
    }

    protected normalize(payload: NotePayload) {
        return {title: payload.title.trim(), body: payload.body.trim()}
    }

    protected isBlank(payload: NotePayload) {
        return !payload.title.trim() && !payload.body.trim()
    }

    protected collectAssetKeys(payload: NotePayload) {
        return [...payload.body.matchAll(/file:(\S+)/g)].map(m => m[1]!)
    }

    override publishSchema() {
        return z.object({title: z.string().trim().min(1, 'required')})
    }
}

/** Minimal in-memory stand-in for the Amplify client: Note (id) and Draft (entityType + entityId). */
function fakeClient() {
    const tables: Record<string, any[]> = {Note: [], Draft: []}
    const idOf = (model: string, input: any) =>
        model === 'Draft' ? (r: any) => r.entityType === input.entityType && r.entityId === input.entityId : (r: any) => r.id === input.id
    const calls: string[] = []
    const model = (name: string) => ({
        async get(input: any) {
            const row = tables[name]!.find(idOf(name, input))
            return {data: row ? structuredClone(row) : null} // the real client hands out copies, never the stored row
        },
        async create(input: any) {
            calls.push(`${name}.create`)
            // Like DynamoDB: a create on a key that exists is refused, also when that row is soft-deleted.
            if (name === 'Draft' && tables[name]!.some(idOf(name, input))) return {data: null, errors: [{message: 'The conditional request failed'}]}
            const row = name === 'Draft' ? {...input} : {id: crypto.randomUUID(), ...input}
            tables[name]!.push(row)
            return {data: {...row}}
        },
        async update(input: any) {
            calls.push(`${name}.update`)
            const row = tables[name]!.find(idOf(name, input))
            if (!row) return {data: null, errors: [{message: 'not found'}]}
            Object.assign(row, input)
            return {data: {...row}}
        },
        async delete(input: any) {
            calls.push(`${name}.delete`)
            const i = tables[name]!.findIndex(idOf(name, input))
            if (i >= 0) tables[name]!.splice(i, 1)
            return {data: {}}
        },
    })
    // Nothing is hard-deleted: a deleted row stays in `tables` with `deletedAt`, and counts as gone for readers.
    const alive = (name: string) => tables[name]!.filter(row => !row.deletedAt)
    return {tables, alive, calls, client: {models: {Note: model('Note'), Draft: model('Draft')}}}
}

describe('DraftEntity (generic working-copy lifecycle)', () => {
    let fake: ReturnType<typeof fakeClient>
    let removed: string[]
    let note: NoteDraft

    beforeEach(() => {
        fake = fakeClient()
        removed = []
        const deps: DraftDeps = {
            client: fake.client,
            removeFiles: async keys => {
                removed.push(...keys)
            },
            currentUserId: () => 'user-1',
            t: key => key,
        }
        note = new NoteDraft(deps)
    })

    describe('before it is loaded', () => {
        it('every derived value is safe to read: the editor session watches them from the moment it is created', () => {
            // Regression: `normalize` once ran on the empty placeholder payload and threw, which blanked every editor page.
            expect(() => {
                void note.snapshot.value
                void note.isDirty.value
                void note.differsFromLive.value
                void note.hasUnpublishedChanges.value
                void note.canPublish.value
                void note.title.value
            }).not.toThrow()
            expect(note.isDirty.value).toBe(false)
        })

        it('autosave has nothing to do and writes nothing', async () => {
            expect(await note.saveDraft()).toBe(true)
            expect(fake.alive('Draft')).toHaveLength(0)
        })
    })

    describe('a new, never-published item', () => {
        it('starts blank, is not dirty and writes nothing until something is entered', async () => {
            expect(await note.load(null)).toBe('ready')
            expect(note.isDirty.value).toBe(false)
            await note.saveDraft()
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(fake.alive('Note')).toHaveLength(0)
        })

        it('autosaves into the Draft row; the live row exists but stays unpublished', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            expect(note.isDirty.value).toBe(true)
            expect(await note.saveDraft()).toBe(true)

            expect(fake.tables.Note).toEqual([expect.objectContaining({published: false})]) // invisible to the public API
            expect(fake.tables.Draft).toHaveLength(1)
            expect(fake.tables.Draft[0]).toMatchObject({entityType: 'Note', entityId: note.entityId.value})
            expect(note.isDirty.value).toBe(false)
            expect(note.hasDraftRow.value).toBe(true)
        })

        it('a second save updates the same Draft row instead of creating another', async () => {
            await note.load(null)
            note.payload.value.title = 'One'
            await note.saveDraft()
            note.payload.value.title = 'Two'
            await note.saveDraft()
            expect(fake.tables.Draft).toHaveLength(1)
            expect(JSON.parse(fake.tables.Draft[0].payload).title).toBe('Two')
        })

        it('refuses to publish while the publish rules fail, and says which field', async () => {
            await note.load(null)
            note.payload.value.body = 'text only'
            const result = await note.publish()
            expect(result).toEqual({ok: false, errors: {title: 'required'}})
            expect(fake.alive('Note')).toHaveLength(0)
        })

        it('the first save creates the live row unpublished (database-generated id); publishing updates it and clears the draft', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            await note.saveDraft()
            const id = note.entityId.value
            expect(fake.tables.Note).toEqual([expect.objectContaining({id, published: false})])

            const result = await note.publish()
            expect(result.ok).toBe(true)
            expect(fake.tables.Note).toEqual([expect.objectContaining({id, title: 'Hello', published: true})])
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(note.isPublished.value).toBe(true)
            expect(note.hasDraftRow.value).toBe(false)
            expect(note.canPublish.value).toBe(false) // identical to the published version
        })

        it('discarding something never published removes it completely, including uploaded files', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            note.registerAsset('img/a.png')
            await note.saveDraft()
            await note.discard()
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(removed).toEqual(['img/a.png'])
        })
    })

    describe('a published item being edited', () => {
        let id: string

        beforeEach(async () => {
            fake.tables.Note.push({id: 'n1', title: 'Live title', body: 'Live body file:img/live.png', published: true, owner: 'author-1'})
            id = 'n1'
            await note.load(id)
        })

        it('opens the live version, not dirty, with nothing to publish', () => {
            expect(note.payload.value).toEqual({title: 'Live title', body: 'Live body file:img/live.png'})
            expect(note.isDirty.value).toBe(false)
            expect(note.hasUnpublishedChanges.value).toBe(false)
            expect(note.canPublish.value).toBe(false)
            expect(note.ownerId.value).toBe('author-1')
        })

        it('autosave never touches the live row: visitors keep seeing the published version', async () => {
            note.payload.value.title = 'Edited'
            await note.saveDraft()
            expect(fake.tables.Note[0]).toMatchObject({title: 'Live title'})
            expect(fake.tables.Draft).toHaveLength(1)
            expect(fake.tables.Draft[0].owner).toBe('author-1') // stays in the author's drafts even if a moderator edits
            expect(note.hasUnpublishedChanges.value).toBe(true)
            expect(note.canPublish.value).toBe(true)
        })

        it('a cosmetic difference (extra spaces) does not count as a change', () => {
            note.payload.value.title = '  Live title  '
            expect(note.hasUnpublishedChanges.value).toBe(false)
        })

        it('reopening picks up the draft instead of the live row', async () => {
            note.payload.value.title = 'Edited'
            await note.saveDraft()

            const again = new NoteDraft({client: fake.client, removeFiles: async () => {}, currentUserId: () => 'u', t: k => k})
            await again.load(id)
            expect(again.payload.value.title).toBe('Edited')
            expect(again.hasDraftRow.value).toBe(true)
            expect(again.isDirty.value).toBe(false) // opening is never a change, so no autosave on open
        })

        it('publish copies the draft over the live row and clears the draft', async () => {
            note.payload.value.title = 'Edited'
            await note.saveDraft()
            const result = await note.publish()
            expect(result.ok).toBe(true)
            expect(fake.tables.Note[0]).toMatchObject({title: 'Edited', published: true})
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(note.hasUnpublishedChanges.value).toBe(false)
        })

        it('publish deletes files the new version no longer uses, and keeps the ones it still uses', async () => {
            note.payload.value.body = 'New body file:img/new.png'
            note.registerAsset('img/new.png')
            note.registerAsset('img/abandoned.png') // uploaded while editing, then removed from the text
            await note.saveDraft()
            await note.publish()
            expect(removed.sort()).toEqual(['img/abandoned.png', 'img/live.png'])
        })

        it('autosave never deletes a file, even one the draft no longer references', async () => {
            note.payload.value.body = 'no images any more'
            await note.saveDraft()
            expect(removed).toEqual([])
        })

        it('discard returns to the published version and deletes only files added in the draft', async () => {
            note.payload.value.title = 'Edited'
            note.payload.value.body = 'Edited file:img/draft-only.png'
            note.registerAsset('img/draft-only.png')
            note.registerAsset('img/live.png') // also referenced by the live version: must survive
            await note.saveDraft()

            await note.discard()
            expect(removed).toEqual(['img/draft-only.png'])
            expect(note.payload.value.title).toBe('Live title')
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(fake.tables.Note[0]).toMatchObject({title: 'Live title', published: true})
            expect(note.hasUnpublishedChanges.value).toBe(false)
        })

        it.each(['publish', 'discard'] as const)('a new edit after %s updates the soft-deleted draft row instead of creating it again', async (action) => {
            note.payload.value.title = 'Edited'
            await note.saveDraft()
            await note[action]()

            const again = new NoteDraft({client: fake.client, removeFiles: async () => {}, currentUserId: () => 'u', t: k => k})
            await again.load(id)
            expect(again.hasDraftRow.value).toBe(false)

            // Both the editor that stayed open and a freshly opened one.
            for (const [editor, title] of [[note, 'Same editor'], [again, 'Reopened']] as const) {
                fake.calls.length = 0
                editor.payload.value.title = title
                expect(await editor.saveDraft()).toBe(true)
                expect(fake.calls).toEqual(['Draft.update'])
                expect(editor.hasDraftRow.value).toBe(true)
                expect(fake.alive('Draft')).toHaveLength(1)
                expect(JSON.parse(fake.tables.Draft[0].payload).title).toBe(title)
            }
        })

        it('unpublish takes the live row offline without touching its content', async () => {
            await note.unpublish()
            expect(fake.tables.Note[0]).toMatchObject({title: 'Live title', published: false})
            expect(note.isPublished.value).toBe(false)
            expect(note.canPublish.value).toBe(true)
        })

        it('remove deletes the live row, the draft and every file', async () => {
            note.payload.value.title = 'Edited'
            note.registerAsset('img/draft-only.png')
            await note.saveDraft()
            await note.remove()
            expect(fake.alive('Note')).toHaveLength(0)
            expect(fake.alive('Draft')).toHaveLength(0)
            expect(removed.sort()).toEqual(['img/draft-only.png', 'img/live.png'])
        })
    })

    describe('telemetry', () => {
        beforeEach(() => {
            vi.mocked(trackEvent).mockClear()
            vi.mocked(captureHandledError).mockClear()
        })

        it('counts what people do, with labels only (never what they typed)', async () => {
            await note.load(null)
            note.payload.value.title = 'A private title'
            await note.saveDraft()
            await note.publish()

            const events = vi.mocked(trackEvent).mock.calls
            expect(events).toContainEqual(['draft_opened', {entity: 'Note', kind: 'new'}])
            expect(events).toContainEqual(['draft_saved', {entity: 'Note', kind: 'new'}])
            expect(events).toContainEqual(['draft_published', {entity: 'Note', created: true}])
            expect(JSON.stringify(events)).not.toContain('A private title')
        })

        it('validates through the one schema the editor also uses', () => {
            expect(note.publishSchema()?.safeParse({title: '  '}).success).toBe(false)
            expect(note.validate({title: '', body: ''})).toEqual({title: 'required'})
            expect(note.validate({title: 'ok', body: ''})).toEqual({})
        })

        it('reports a failed lifecycle action once, counts it, and still throws to the caller', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            await note.publish()
            ;(fake.client.models.Note as any).update = async () => ({data: null, errors: [{message: 'boom'}]})

            await expect(note.unpublish()).rejects.toThrow('boom')

            expect(captureHandledError).toHaveBeenCalledTimes(1)
            expect(vi.mocked(captureHandledError).mock.calls[0]![1]).toEqual({context: 'DraftEntity.unpublish.Note'})
            expect(vi.mocked(trackEvent).mock.calls).toContainEqual(['draft_failed', {entity: 'Note', action: 'unpublish'}])
        })
    })

    describe('unpublish with a reason and the conflict marker', () => {
        /** An entity whose backend operation takes the reason (as the store's does) */
        class ReasonedNote extends NoteDraft {
            readonly seen: unknown[] = []

            protected override async takeOffline(options?: {reason?: string; note?: string}): Promise<NoteLive> {
                this.seen.push(options)
                return {...this.live.value!, published: false}
            }
        }

        function reasoned() {
            return new ReasonedNote({client: fake.client, removeFiles: async () => undefined, currentUserId: () => 'user-1', t: key => key})
        }

        beforeEach(() => {
            fake.tables.Note.push({id: 'n1', title: 'Live title', body: '', published: true, owner: 'author-1'})
        })

        it('hands the options to the hook', async () => {
            const entity = reasoned()
            await entity.load('n1')
            await entity.unpublish({reason: 'scam', note: 'fake shop'})
            expect(entity.seen).toEqual([{reason: 'scam', note: 'fake shop'}])
            expect(entity.isPublished.value).toBe(false)
        })

        it('keeps today\'s raw update when nobody overrides the hook', async () => {
            await note.load('n1')
            await note.unpublish({reason: 'ignored'})
            expect(fake.tables.Note[0]).toMatchObject({published: false})
        })

        it('reads the conflict marker from the draft row', async () => {
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n1', payload: JSON.stringify({title: 'Mine', body: ''}), assetKeys: [], conflictFields: ['title', null]})
            await note.load('n1')
            expect(note.conflictFields.value).toEqual(['title'])
        })

        it('autosave keeps the marker; an explicit save clears it, even with nothing else changed', async () => {
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n1', payload: JSON.stringify({title: 'Mine', body: ''}), assetKeys: [], conflictFields: ['title']})
            await note.load('n1')
            note.payload.value.body = 'typing'
            await note.saveDraft()
            expect(fake.tables.Draft[0]).toMatchObject({conflictFields: ['title']})
            expect(note.conflictFields.value).toEqual(['title'])

            await note.saveDraft({explicit: true})
            expect(fake.tables.Draft[0]).toMatchObject({conflictFields: null})
            expect(note.conflictFields.value).toEqual([])
        })

        it('discarding the draft takes the marker with it', async () => {
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n1', payload: JSON.stringify({title: 'Mine', body: ''}), assetKeys: [], conflictFields: ['title']})
            await note.load('n1')
            await note.discard()
            expect(note.conflictFields.value).toEqual([])
        })

        it.each(['publish', 'discard'] as const)('the notice does not come back on a new draft after %s', async (action) => {
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n1', payload: JSON.stringify({title: 'Mine', body: ''}), assetKeys: [], conflictFields: ['title']})
            await note.load('n1')
            await note[action]()
            note.payload.value.title = 'A new edit'
            await note.saveDraft()

            await note.load('n1')
            expect(note.hasDraftRow.value).toBe(true)
            expect(note.conflictFields.value).toEqual([])
        })
    })

    describe('robustness', () => {
        it('reports an unknown id as notFound', async () => {
            expect(await note.load('nope')).toBe('notFound')
        })

        it('keeps the item dirty, reports the error and lets a retry succeed when a save fails', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            const create = fake.client.models.Draft.create
            fake.client.models.Draft.create = async () => ({data: null, errors: [{message: 'network'}]}) as any
            fake.client.models.Draft.update = async () => ({data: null, errors: [{message: 'network'}]}) as any

            expect(await note.saveDraft()).toBe(false)
            expect(note.saveState.value).toBe('error')
            expect(note.isDirty.value).toBe(true)

            fake.client.models.Draft.create = create
            expect(await note.saveDraft()).toBe(true)
            expect(note.saveState.value).toBe('saved')
            expect(note.isDirty.value).toBe(false)
        })

        it('survives a draft whose payload is corrupt by falling back to the published version', async () => {
            fake.tables.Note.push({id: 'n2', title: 'Live', body: '', published: true})
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n2', payload: '{not json', assetKeys: []})
            await note.load('n2')
            expect(note.payload.value.title).toBe('Live')
        })

        it('fills fields added to the entity after an older draft was saved', async () => {
            fake.tables.Draft.push({entityType: 'Note', entityId: 'n3', payload: JSON.stringify({title: 'Old'}), assetKeys: []})
            await note.load('n3')
            expect(note.payload.value).toEqual({title: 'Old', body: ''})
        })
    })
})
