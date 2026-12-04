import {createPinia, setActivePinia} from 'pinia'
import {beforeEach, describe, expect, it, vi} from 'vitest'

type Row = {userId: string; moduleKey: string; values: string}

const rows: Row[] = []
const calls = {create: 0, update: 0}

vi.mock('@/composables/useData', () => ({
  useData: () => ({
    models: {
      ModuleSettings: {
        list: async ({filter}: {filter: {userId: {eq: string}}}) => ({
          data: rows.filter(row => row.userId === filter.userId.eq),
          nextToken: null,
        }),
        get: async ({userId, moduleKey}: {userId: string; moduleKey: string}) => ({
          data: rows.find(row => row.userId === userId && row.moduleKey === moduleKey) ?? null,
        }),
        create: async (row: Row) => {
          calls.create++
          rows.push(row)
          return {data: row}
        },
        update: async (row: Row) => {
          calls.update++
          Object.assign(rows.find(r => r.userId === row.userId && r.moduleKey === row.moduleKey)!, row)
          return {data: row}
        },
      },
    },
  }),
}))
vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn()}))

const {useSettings} = await import('../../src/composables/useSettings')
const {useModuleSettingsStore} = await import('../../src/stores/moduleSettings')

const DEFAULTS = {viewMode: 'grid', sortBy: 'default'}

beforeEach(() => {
  rows.length = 0
  calls.create = 0
  calls.update = 0
  vi.stubGlobal('window', {setTimeout, clearTimeout})
  setActivePinia(createPinia())
})

describe('useSettings', () => {
  it('reads the defaults until something is stored', () => {
    const settings = useSettings('Tip', DEFAULTS)
    expect(settings.viewMode).toBe('grid')
    expect(settings.sortBy).toBe('default')
  })

  it('writes through to the shared store, and other callers see it', () => {
    const settings = useSettings('Tip', DEFAULTS)
    settings.viewMode = 'list'
    expect(useSettings('Tip', DEFAULTS).viewMode).toBe('list')
    expect(useSettings('Store', DEFAULTS).viewMode).toBe('grid')
    expect(useModuleSettingsStore().values).toEqual({Tip: {viewMode: 'list'}})
  })

  it('counts only real changes', () => {
    const store = useModuleSettingsStore()
    const settings = useSettings('Tip', DEFAULTS)
    settings.viewMode = 'list'
    settings.viewMode = 'list'
    expect(store.changeCount).toBe(1)
  })

  it('only exposes the declared keys', () => {
    expect(Object.keys(useSettings('Tip', DEFAULTS))).toEqual(['viewMode', 'sortBy'])
  })
})

describe('cloud sync', () => {
  it('hydrates cloud values per module and keeps defaults for the rest', async () => {
    rows.push({userId: 'u1', moduleKey: 'Tip', values: '{"viewMode":"list"}'})
    rows.push({userId: 'someone-else', moduleKey: 'Tip', values: '{"viewMode":"grid","sortBy":"x"}'})
    await useModuleSettingsStore().hydrateFromCloud('u1')

    const settings = useSettings('Tip', DEFAULTS)
    expect(settings.viewMode).toBe('list')
    expect(settings.sortBy).toBe('default')
    expect(useModuleSettingsStore().changeCount).toBe(0)
  })

  it('does not overwrite a module with a change that is still waiting to be saved', async () => {
    rows.push({userId: 'u1', moduleKey: 'Tip', values: '{"viewMode":"grid"}'})
    const store = useModuleSettingsStore()
    useSettings('Tip', DEFAULTS).viewMode = 'list'
    await store.hydrateFromCloud('u1')
    expect(useSettings('Tip', DEFAULTS).viewMode).toBe('list')
  })

  it('flush creates the row of a changed module only, then updates it', async () => {
    const store = useModuleSettingsStore()
    useSettings('Tip', DEFAULTS).viewMode = 'list'
    await store.flush('u1')
    expect(rows).toEqual([{userId: 'u1', moduleKey: 'Tip', values: '{"viewMode":"list"}'}])
    expect(calls).toEqual({create: 1, update: 0})

    useSettings('Tip', DEFAULTS).sortBy = 'title-asc'
    await store.flush()
    expect(rows[0]!.values).toBe('{"viewMode":"list","sortBy":"title-asc"}')
    expect(calls).toEqual({create: 1, update: 1})
  })

  it('does not save anything when nobody is signed in', async () => {
    const store = useModuleSettingsStore()
    useSettings('Tip', DEFAULTS).viewMode = 'list'
    await store.flush()
    expect(rows).toEqual([])
  })
})
