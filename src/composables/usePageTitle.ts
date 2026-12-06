import {onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter} from 'vue'

/** The page's own name for the tab title, set by the page that shows an item. `owner` tells which page set it. */
const override = shallowRef<{owner: symbol, title: string} | null>(null)

/** What the current page named itself, if it did (read by `useDocumentTitle`). */
export function pageTitleOverride(): string | null {
  return override.value?.title ?? null
}

/**
 * For a page that shows one item: puts the item's name in the tab title (`Cosplay armour basics · Cosplay Resources`).
 * Until the name is known (empty or undefined) the page's generic title (`titleKey` in its `definePage`) shows.
 */
export function usePageTitle(title: MaybeRefOrGetter<string | null | undefined>) {
  const owner = Symbol('page-title')
  const release = () => {
    // The next page may already be mounted: only take back what this page set.
    if (override.value?.owner === owner) override.value = null
  }
  watch(() => toValue(title), (value) => {
    if (value) override.value = {owner, title: value}
    else release()
  }, {immediate: true})
  onScopeDispose(release)
}
