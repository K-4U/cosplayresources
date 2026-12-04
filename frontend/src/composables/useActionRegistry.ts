import {computed, shallowRef, toValue, type MaybeRefOrGetter} from 'vue'
import {bindingFires, bindingId, parseBinding, type KeyBinding} from '@/composables/actionKeys'
import {captureHandledError} from '@/plugins/sentry'

/**
 * The one list of things a person can do from the keyboard. Views register their own actions (`usePageActions`), the app
 * registers the global ones; the actions dialog, the single keys and the `?` cheat sheet all read this list, so they
 * cannot drift apart.
 */

/** Where an action is listed. `page` is registered by the current view; the others are the global actions. */
export type ActionGroup = 'page' | 'go' | 'app'

export interface ActionDefinition {
  /** Stable, unique, small fixed word (also the telemetry label): `item.edit`, `go.tips`. Never a title or an id of a person. */
  id: string
  group: ActionGroup
  /** i18n key (or a getter when the label depends on state, e.g. Publish / Publish changes). */
  labelKey: MaybeRefOrGetter<string>
  /** i18n key with extra search words, e.g. `actions.edit.keywords`. */
  keywordsKey?: string
  icon?: string
  /** `e`, `/`, `?`, `.`, `mod+s`: see `actionKeys.ts`. Several keys may trigger one action (the first is the one shown). Without one the action is dialog-only. */
  key?: string | readonly string[]
  /** Allowed for this person (CASL, signed in). `false` hides the action; its key is then not ours. Default: allowed. */
  permitted?: () => boolean
  /** Possible right now (valid, something to save). `false` greys the action out; its key then does nothing. Default: yes. */
  enabled?: () => boolean
  /** i18n key of the short reason shown next to a greyed-out action. */
  disabledReasonKey?: MaybeRefOrGetter<string>
  /** Values for the `{placeholders}` of the label, e.g. the author of the comment this action is about. */
  labelParams?: MaybeRefOrGetter<Record<string, unknown>>
  /** The action this one belongs under (`go.tips`): the list shows it inset below that one while nothing is typed. List it right after its parent. */
  parentId?: string
  /** Listed only once something is typed in the dialog: for actions that exist many times on a page (one per comment). */
  searchOnly?: boolean
  /** The telemetry label when `id` is unique per item (`comment.reply.<id>`): a small fixed word, `comment.reply`. Default: `id`. */
  metricId?: string
  /** A greyed-out action still keeps its key from the browser (Ctrl/Cmd+S on an editor must never open "Save page as"). */
  claimKeyWhenDisabled?: boolean
  /** Whatever it returns is ignored; a promise that rejects is reported (see `runAction`). */
  run: () => unknown
}

/** An action as the dialog and the key handler see it, with the state read at this moment. */
export interface ResolvedAction {
  id: string
  group: ActionGroup
  labelKey: string
  labelParams?: Record<string, unknown>
  keywordsKey?: string
  icon?: string
  /** Every key that triggers it; the first is the one shown. */
  bindings: KeyBinding[]
  enabled: boolean
  disabledReasonKey?: string
  parentId?: string
  searchOnly: boolean
  metricId: string
  claimKeyWhenDisabled: boolean
  run: ActionDefinition['run']
}

interface Registration {
  actions: MaybeRefOrGetter<ActionDefinition[]>
}

/** Groups of actions whose key is wanted twice by actions of the same kind: nothing then decides which one runs. */
export interface ActionConflict {
  key: string
  ids: string[]
}

/** Page actions win over global ones on a shared key, so a clash only counts between actions of the same kind. */
export function findKeyConflicts(actions: readonly ActionDefinition[]): ActionConflict[] {
  const byKey = new Map<string, string[]>()
  for (const action of actions) {
    for (const binding of bindingsOf(action)) {
      const slot = `${action.group === 'page' ? 'page' : 'global'}:${bindingId(binding)}`
      byKey.set(slot, [...(byKey.get(slot) ?? []), action.id])
    }
  }
  return [...byKey.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([slot, ids]) => ({key: slot.slice(slot.indexOf(':') + 1), ids}))
}

function bindingsOf(def: ActionDefinition): KeyBinding[] {
  if (def.key === undefined) return []
  return (typeof def.key === 'string' ? [def.key] : def.key).map(parseBinding)
}

function resolve(def: ActionDefinition): ResolvedAction {
  return {
    id: def.id,
    group: def.group,
    labelKey: toValue(def.labelKey),
    labelParams: def.labelParams === undefined ? undefined : toValue(def.labelParams),
    keywordsKey: def.keywordsKey,
    icon: def.icon,
    bindings: bindingsOf(def),
    enabled: def.enabled?.() ?? true,
    disabledReasonKey: def.disabledReasonKey === undefined ? undefined : toValue(def.disabledReasonKey),
    parentId: def.parentId,
    searchOnly: def.searchOnly ?? false,
    metricId: def.metricId ?? def.id,
    claimKeyWhenDisabled: def.claimKeyWhenDisabled ?? false,
    run: def.run,
  }
}

/** Runs an action. A failure (thrown, or a rejected promise) is reported, never left to break the key handler or the dialog. */
export function runAction(action: ResolvedAction): void {
  const report = (error: unknown) => captureHandledError(error, {context: `Action.${action.id}`})
  try {
    Promise.resolve(action.run()).catch(report)
  } catch (error) {
    report(error)
  }
}

export function createActionRegistry() {
  const registrations = shallowRef<Registration[]>([])

  /** Everything permitted right now, the current page's actions first. Reactive: re-reads the getters of every action. */
  const actions = computed<ResolvedAction[]>(() => {
    const defs = registrations.value.flatMap((r) => toValue(r.actions)).filter((def) => def.permitted?.() ?? true)
    return defs.map(resolve).sort((a, b) => Number(b.group === 'page') - Number(a.group === 'page'))
  })

  /**
   * Adds actions (a plain list, or a getter/ref when they depend on state) and returns the function that removes them
   * again. A key wanted twice by actions of the same kind warns in development.
   */
  function register(list: MaybeRefOrGetter<ActionDefinition[]>): () => void {
    const registration: Registration = {actions: list}
    registrations.value = [...registrations.value, registration]
    if (import.meta.env.DEV) {
      const all = registrations.value.flatMap((r) => toValue(r.actions))
      for (const {key, ids} of findKeyConflicts(all)) console.warn(`[actions] key "${key}" is wanted by ${ids.join(', ')}`)
      const ids = all.map((a) => a.id)
      for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) console.warn(`[actions] id "${id}" is registered twice`)
    }
    return () => {
      registrations.value = registrations.value.filter((r) => r !== registration)
    }
  }

  /** The action this keydown stands for (a page action before a global one), or `null` when the key is not ours. */
  function actionForEvent(event: KeyboardEvent): ResolvedAction | null {
    return actions.value.find((a) => a.bindings.some((binding) => bindingFires(event, binding))) ?? null
  }

  /**
   * Runs the action the keydown stands for. A greyed-out action does nothing and leaves the key alone, so it keeps its
   * normal behaviour (unless it `claimKeyWhenDisabled`: then the key is consumed and nothing happens); otherwise the key
   * is consumed. Returns the action that ran, for telemetry.
   */
  function dispatchKey(event: KeyboardEvent): ResolvedAction | null {
    const action = actionForEvent(event)
    if (!action) return null
    if (!action.enabled) {
      if (action.claimKeyWhenDisabled) event.preventDefault()
      return null
    }
    event.preventDefault()
    runAction(action)
    return action
  }

  return {actions, register, actionForEvent, dispatchKey}
}

/** The registry the app shares: the actions dialog, the key handler and every view's `usePageActions` use this one. */
const registry = createActionRegistry()

export function useActionRegistry() {
  return registry
}
