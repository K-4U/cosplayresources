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
            tables[name]!.push({...input})
            return {data: {...input}}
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
    return {tables, calls, client: {models: {Note: model('Note'), Draft: model('Draft')}}}
}

describe('DraftEntity (generic working-copy lifecycle)', () => {
    let fake: ReturnType<typeof fakeClient>
    let removed: string[]
    let note: NoteDraft
    let audit: ReturnType<typeof vi.fn>

    beforeEach(() => {
        audit = vi.fn(async () => undefined)
        fake = fakeClient()
        removed = []
        const deps: DraftDeps = {
            client: fake.client,
            removeFiles: async keys => {
                removed.push(...keys)
            },
            currentUserId: () => 'user-1',
            t: key => key,
            audit,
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
            expect(fake.tables.Draft).toHaveLength(0)
        })
    })

    describe('a new, never-published item', () => {
        it('starts blank, is not dirty and writes nothing until something is entered', async () => {
            expect(await note.load(null)).toBe('ready')
            expect(note.isDirty.value).toBe(false)
            await note.saveDraft()
            expect(fake.tables.Draft).toHaveLength(0)
            expect(fake.tables.Note).toHaveLength(0)
        })

        it('autosaves into the Draft row only, never into the live model', async () => {
            await note.load(null)
            note.payload.value.title = 'Hello'
            expect(note.isDirty.value).toBe(true)
            expect(await note.saveDraft()).toBe(true)

            expect(fake.tables.Note).toHaveLength(0) // invisible to the public API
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
            expect(fake.tables.Note).toHaveLength(0)
        })

        it('publishing creates the live row with the SAME id, marks it published and clears the draft', async () => {
            await note.load(null)
            const id = note.entityId.value
            note.payload.value.title = 'Hello'
            await note.saveDraft()

            const result = await note.publish()
            expect(result.ok).toBe(true)
            expect(fake.tables.Note).toEqual([expect.objectContaining({id, title: 'Hello', published: true})])
            expect(fake.tables.Draft).toHaveLength(0)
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
            expect(fake.tables.Draft).toHaveLength(0)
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
            expect(fake.tables.Draft).toHaveLength(0)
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
            expect(fake.tables.Draft).toHaveLength(0)
            expect(fake.tables.Note[0]).toMatchObject({title: 'Live title', published: true})
            expect(note.hasUnpublishedChanges.value).toBe(false)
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
            expect(fake.tables.Note).toHaveLength(0)
            expect(fake.tables.Draft).toHaveLength(0)
            expect(removed.sort()).toEqual(['img/draft-only.png', 'img/live.png'])
        })
    })

    describe('audit log', () => {
        const published = async (title: string) => {
            await note.load(null)
            note.payload.value.title = title
            await note.publish()
        }

        it('logs a first publish as "publish", with nothing before and the whole item after, as JSON', async () => {
            await published('Hello')

            expect(audit).toHaveBeenCalledTimes(1)
            const entry = audit.mock.calls[0]![0]
            expect(entry).toMatchObject({entityType: 'Note', action: 'publish', entityLabel: 'Hello'})
            expect(entry.oldValue).toBeUndefined()
            expect(JSON.parse(entry.newValue)).toMatchObject({title: 'Hello'})
        })

        it('logs publishing changes with the old and the new version as JSON', async () => {
            await published('First')
            audit.mockClear()
            note.payload.value.title = 'Second'
            await note.publish()

            const entry = audit.mock.calls[0]![0]
            expect(entry.action).toBe('publish')
            expect(JSON.parse(entry.oldValue).title).toBe('First')
            expect(JSON.parse(entry.newValue).title).toBe('Second')
        })

        it('logs taking an item offline and putting it back, without touching its content', async () => {
            await published('Hello')
            audit.mockClear()

            await note.unpublish()
            await note.republish()

            expect(audit.mock.calls.map(([entry]) => [entry.action, entry.field, entry.oldValue, entry.newValue])).toEqual([
                ['unpublish', 'published', 'true', 'false'],
                ['publish', 'published', 'false', 'true'],
            ])
            expect(note.isPublished.value).toBe(true)
        })

        it('logs a delete with the item as it was', async () => {
            await published('Hello')
            audit.mockClear()
            await note.remove()

            const entry = audit.mock.calls[0]![0]
            expect(entry.action).toBe('delete')
            expect(JSON.parse(entry.oldValue).title).toBe('Hello')
        })

        it('logs nothing for a draft that was never published (nothing visitors saw changed)', async () => {
            await note.load(null)
            note.payload.value.title = 'Only a draft'
            await note.saveDraft()
            await note.remove()
            expect(audit).not.toHaveBeenCalled()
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
        /** An entity whose backend operation takes the reason (as the store's does) and writes the audit row itself. */
        class ReasonedNote extends NoteDraft {
            readonly seen: unknown[] = []

            protected override async takeOffline(options?: {reason?: string; note?: string}): Promise<NoteLive> {
                this.seen.push(options)
                return {...this.live.value!, published: false}
            }

            protected override get auditsOwnUnpublish() {
                return true
            }
        }

        function reasoned() {
            return new ReasonedNote({client: fake.client, removeFiles: async () => undefined, currentUserId: () => 'user-1', t: key => key, audit})
        }

        beforeEach(() => {
            fake.tables.Note.push({id: 'n1', title: 'Live title', body: '', published: true, owner: 'author-1'})
        })

        it('hands the options to the hook, and skips its own audit row when the hook wrote one', async () => {
            const entity = reasoned()
            await entity.load('n1')
            await entity.unpublish({reason: 'scam', note: 'fake shop'})
            expect(entity.seen).toEqual([{reason: 'scam', note: 'fake shop'}])
            expect(entity.isPublished.value).toBe(false)
            expect(audit).not.toHaveBeenCalled()
        })

        it('keeps today\'s raw update (and audit row) when nobody overrides the hook', async () => {
            await note.load('n1')
            await note.unpublish({reason: 'ignored'})
            expect(fake.tables.Note[0]).toMatchObject({published: false})
            expect(audit).toHaveBeenCalledTimes(1)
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
