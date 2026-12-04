import {afterEach, describe, expect, it, vi} from 'vitest'
import {ref} from 'vue'
import {createActionRegistry, findKeyConflicts, runAction, useActionRegistry, type ActionDefinition} from '@/composables/useActionRegistry'
import {captureHandledError} from '@/plugins/sentry'

vi.mock('@/plugins/sentry', () => ({captureHandledError: vi.fn(), trackEvent: vi.fn()}))

function key(k: string, init: Partial<KeyboardEvent> = {}) {
  return {key: k, defaultPrevented: false, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), ...init} as unknown as KeyboardEvent
}

function action(id: string, init: Partial<ActionDefinition> = {}): ActionDefinition {
  return {id, group: 'page', labelKey: `actions.${id}`, run: vi.fn(), ...init}
}

afterEach(() => vi.restoreAllMocks())

describe('action registry: options', () => {
  it('a greyed-out action that claims its key swallows it without running', () => {
    const registry = createActionRegistry()
    const run = vi.fn()
    registry.register([action('draft.save', {key: 'mod+s', enabled: () => false, claimKeyWhenDisabled: true, run})])
    const event = key('s', {ctrlKey: true})

    expect(registry.dispatchKey(event)).toBeNull()
    expect(event.preventDefault).toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('a greyed-out action without the option leaves its key to the browser', () => {
    const registry = createActionRegistry()
    registry.register([action('draft.save', {key: 'mod+s', enabled: () => false})])
    const event = key('s', {ctrlKey: true})

    expect(registry.dispatchKey(event)).toBeNull()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('label parameters are read again with the state, and an action is listed unless it is search-only', () => {
    const registry = createActionRegistry()
    const author = ref('Maker')
    registry.register(() => [action('comment.reply.1', {labelParams: () => ({author: author.value}), searchOnly: true, metricId: 'comment.reply'})])

    expect(registry.actions.value[0]).toMatchObject({labelParams: {author: 'Maker'}, searchOnly: true, metricId: 'comment.reply'})
    author.value = 'Other'
    expect(registry.actions.value[0].labelParams).toEqual({author: 'Other'})
    registry.register([action('item.edit')])
    expect(registry.actions.value.find((a) => a.id === 'item.edit')).toMatchObject({searchOnly: false, metricId: 'item.edit'})
  })
})

describe('action registry: listing', () => {
  it('lists registered actions, the current page first, and drops them when the view unmounts', () => {
    const registry = createActionRegistry()
    registry.register([action('go.tips', {group: 'go'}), action('app.theme', {group: 'app'})])
    const unregisterPage = registry.register([action('item.edit')])

    expect(registry.actions.value.map((a) => a.id)).toEqual(['item.edit', 'go.tips', 'app.theme'])
    unregisterPage()
    expect(registry.actions.value.map((a) => a.id)).toEqual(['go.tips', 'app.theme'])
  })

  it('an action that is not permitted is not listed at all', () => {
    const registry = createActionRegistry()
    const signedIn = ref(false)
    registry.register([action('item.favourite', {permitted: () => signedIn.value})])

    expect(registry.actions.value).toEqual([])
    signedIn.value = true
    expect(registry.actions.value.map((a) => a.id)).toEqual(['item.favourite'])
  })

  it('a greyed-out action is listed, with its reason, and follows the state of the view', () => {
    const registry = createActionRegistry()
    const valid = ref(false)
    registry.register([action('draft.publish', {enabled: () => valid.value, disabledReasonKey: 'actions.publishInvalid'})])

    expect(registry.actions.value[0]).toMatchObject({enabled: false, disabledReasonKey: 'actions.publishInvalid'})
    valid.value = true
    expect(registry.actions.value[0].enabled).toBe(true)
  })

  it('a list or label that depends on state is read again when the state changes', () => {
    const registry = createActionRegistry()
    const published = ref(false)
    registry.register(() => [action('draft.publish', {labelKey: () => (published.value ? 'actions.publishChanges' : 'actions.publish')})])

    expect(registry.actions.value[0].labelKey).toBe('actions.publish')
    published.value = true
    expect(registry.actions.value[0].labelKey).toBe('actions.publishChanges')
  })

  it('the app shares one registry', () => {
    expect(useActionRegistry()).toBe(useActionRegistry())
  })
})

describe('action registry: keys', () => {
  it('a key runs its action, consumes the key, and says which action it was', () => {
    const registry = createActionRegistry()
    const edit = action('item.edit', {key: 'e'})
    registry.register([edit])
    const event = key('e')

    expect(registry.dispatchKey(event)?.id).toBe('item.edit')
    expect(edit.run).toHaveBeenCalledOnce()
    expect(event.preventDefault).toHaveBeenCalledOnce()
  })

  it('a key that is nobody\'s keeps its normal behaviour', () => {
    const registry = createActionRegistry()
    registry.register([action('item.edit', {key: 'e'})])
    const event = key('g')

    expect(registry.dispatchKey(event)).toBeNull()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('a page action wins over a global one on the same key, whichever was registered first', () => {
    const registry = createActionRegistry()
    const page = action('item.search', {key: '/'})
    const global = action('app.search', {group: 'app', key: '/'})
    registry.register([global])
    registry.register([page])

    expect(registry.dispatchKey(key('/'))?.id).toBe('item.search')
    expect(page.run).toHaveBeenCalledOnce()
    expect(global.run).not.toHaveBeenCalled()
  })

  it('once the view is gone the global action has the key again', () => {
    const registry = createActionRegistry()
    registry.register([action('app.search', {group: 'app', key: '/'})])
    const unregister = registry.register([action('item.search', {key: '/'})])
    unregister()

    expect(registry.dispatchKey(key('/'))?.id).toBe('app.search')
  })

  it('a greyed-out action does nothing and leaves the key alone', () => {
    const registry = createActionRegistry()
    const publish = action('draft.publish', {key: 'p', enabled: () => false})
    registry.register([publish])
    const event = key('p')

    expect(registry.dispatchKey(event)).toBeNull()
    expect(publish.run).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('an action that is not permitted does not own its key: the next one does', () => {
    const registry = createActionRegistry()
    registry.register([action('app.search', {group: 'app', key: '/'})])
    registry.register([action('item.search', {key: '/', permitted: () => false})])

    expect(registry.dispatchKey(key('/'))?.id).toBe('app.search')
  })

  it('a modifier key fires from a field, a bare key does not', () => {
    const registry = createActionRegistry()
    registry.register([action('draft.save', {key: 'mod+s'}), action('item.edit', {key: 'e'})])
    class FakeElement {
      closest() {
        return this
      }
    }
    vi.stubGlobal('Element', FakeElement)
    const target = new FakeElement() as unknown as EventTarget

    expect(registry.dispatchKey(key('s', {ctrlKey: true, target}))?.id).toBe('draft.save')
    expect(registry.dispatchKey(key('e', {target}))).toBeNull()
    vi.unstubAllGlobals()
  })

  it('one action can have several keys, and the first is the one to show', () => {
    const registry = createActionRegistry()
    const open = action('app.actions', {group: 'app', key: ['mod+k', '.']})
    registry.register([open])

    expect(registry.actions.value[0].bindings.map((b) => b.key)).toEqual(['k', '.'])
    expect(registry.dispatchKey(key('k', {ctrlKey: true}))?.id).toBe('app.actions')
    expect(registry.dispatchKey(key('.'))?.id).toBe('app.actions')
    expect(open.run).toHaveBeenCalledTimes(2)
  })

  it('a dialog-only action has no key to press', () => {
    const registry = createActionRegistry()
    registry.register([action('app.signOut', {group: 'app'})])

    expect(registry.actions.value[0].bindings).toEqual([])
    expect(registry.dispatchKey(key('s'))).toBeNull()
  })
})

describe('action registry: a failing action', () => {
  it('is reported, whether it throws or rejects, and never breaks the key handler', async () => {
    const registry = createActionRegistry()
    const boom = new Error('boom')
    registry.register([action('a', {key: 'a', run: () => { throw boom }}), action('b', {key: 'b', run: () => Promise.reject(boom)})])

    expect(() => registry.dispatchKey(key('a'))).not.toThrow()
    registry.dispatchKey(key('b'))
    await Promise.resolve()
    expect(captureHandledError).toHaveBeenCalledWith(boom, {context: 'Action.a'})
    expect(captureHandledError).toHaveBeenCalledWith(boom, {context: 'Action.b'})
  })

  it('runAction runs an action that is fine', () => {
    const registry = createActionRegistry()
    const fine = action('fine')
    registry.register([fine])
    runAction(registry.actions.value[0]!)

    expect(fine.run).toHaveBeenCalledOnce()
  })
})

describe('action registry: key conflicts', () => {
  it('two page actions (or two global ones) on one key clash; a page and a global one do not', () => {
    expect(findKeyConflicts([action('a', {key: 'e'}), action('b', {key: 'E'})])).toEqual([{key: 'e', ids: ['a', 'b']}])
    expect(findKeyConflicts([action('a', {group: 'go', key: 'x'}), action('b', {group: 'app', key: 'x'})])).toEqual([{key: 'x', ids: ['a', 'b']}])
    expect(findKeyConflicts([action('a', {key: 'e'}), action('b', {group: 'app', key: 'e'})])).toEqual([])
  })

  it('a clash on any one of several keys counts', () => {
    expect(findKeyConflicts([action('a', {key: ['mod+k', '.']}), action('b', {key: '.'})])).toEqual([{key: '.', ids: ['a', 'b']}])
  })

  it('a bare key and the modifier key of the same letter are different keys', () => {
    expect(findKeyConflicts([action('a', {key: 's'}), action('b', {key: 'mod+s'})])).toEqual([])
  })

  it('registering a clash warns in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const registry = createActionRegistry()
    registry.register([action('a', {key: 'e'})])
    registry.register([action('b', {key: 'e'})])

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('key "e" is wanted by a, b'))
  })

  it('registering the same id twice warns in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const registry = createActionRegistry()
    registry.register([action('a')])
    registry.register([action('a')])

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('id "a" is registered twice'))
  })
})
