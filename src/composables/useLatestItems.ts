import {computed, onBeforeUnmount, ref, watch, type Ref} from 'vue'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'

interface Options<T> {
  /** CASL subject the visitor must be allowed to read; nothing is requested before that. */
  subject: Subject
  /** One page of the list. Every page is read: the backend does not return rows by date. */
  fetchPage: Parameters<typeof listAll<T>>[0]
  count: number
  /** Leaves out rows that should not be promoted (a closed store, old news). */
  keep?: (item: T) => boolean
}

/** The newest `count` items of a module, for the sections of the home page. A failed request simply gives no items. */
export function useLatestItems<T extends {createdAt?: string | null}>({subject, fetchPage, count, keep = () => true}: Options<T>) {
  const {can} = useAbility<AppAbility>()
  const permitted = computed(() => can('read', subject))
  const items = ref([]) as Ref<T[]>
  const loading = ref(true)
  let active = true
  let started = false

  async function load() {
    try {
      const {items: all} = await listAll<T>(fetchPage)
      if (!active) return
      items.value = all
        .filter(keep)
        .sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''))
        .slice(0, count)
    } catch (error) {
      captureHandledError(error, {context: `useLatestItems.${subject}`})
    } finally {
      if (active) loading.value = false
    }
  }

  watch(permitted, ok => {
    if (!ok || started) return
    started = true
    void load()
  }, {immediate: true})

  onBeforeUnmount(() => {
    active = false
  })

  return {items, loading}
}
