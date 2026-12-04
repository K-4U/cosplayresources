import {computed, onBeforeUnmount, ref, watch} from 'vue'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'
import {FEATURED_MAX_ACTIVE} from '@/modules/featured/config'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'

const permission = {action: 'read', subject: 'Featured'} as const

/**
 * Loads the featured cosplay entries for the home page showcase (only active entries are requested
 * to keep the payload small; `imageVersion` is still checked client-side).
 * Display rule: `active && imageVersion`, ordered by `sortOrder`, capped at FEATURED_MAX_ACTIVE,
 * minus slides whose image failed to load. Credits (live profile data) are resolved per slide in `FeaturedCredit`.
 */
export function useFeaturedSlides() {
  const client = useData()
  const {can} = useAbility<AppAbility>()
  const permitted = computed(() => can(permission.action, permission.subject))

  const records = ref<FeaturedCosplayRecord[]>([])
  const failedIds = ref<string[]>([])
  const loading = ref(true)
  const error = ref(false)
  /** Random start position, drawn once per page load when the entries arrive. */
  const startIndex = ref(0)

  let active = true
  let started = false

  const slides = computed(() =>
      records.value
          .filter(r => r.active && !!r.imageVersion)
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
          .slice(0, FEATURED_MAX_ACTIVE)
          .filter(r => !failedIds.value.includes(r.id)),
  )

  const empty = computed(() => !loading.value && !error.value && slides.value.length === 0)

  async function load() {
    loading.value = true
    error.value = false
    try {
      const all: FeaturedCosplayRecord[] = []
      let nextToken: string | null | undefined
      do {
        const res = await client.models.FeaturedCosplay.list({filter: {active: {eq: true}}, nextToken})
        if (res.errors?.length) throw new Error(res.errors[0]?.message ?? 'FeaturedCosplay.list failed')
        all.push(...(res.data ?? []))
        nextToken = res.nextToken
      } while (nextToken)
      if (!active) return
      records.value = all
      startIndex.value = slides.value.length > 1 ? Math.floor(Math.random() * slides.value.length) : 0
    } catch (err) {
      captureHandledError(err, {context: 'useFeaturedSlides.load'})
      if (!active) return
      records.value = []
      error.value = true
    } finally {
      if (active) loading.value = false
    }
  }

  // Unauthenticated reads are granted through the module's groupActions; wait until the ability allows it.
  watch(permitted, ok => {
    if (!ok || started) return
    started = true
    void load()
  }, {immediate: true})

  /** Called when a slide's image fails to load: the slide is skipped for the rest of the page view. */
  function markFailed(id: string) {
    if (!failedIds.value.includes(id)) failedIds.value = [...failedIds.value, id]
  }

  onBeforeUnmount(() => {
    active = false
  })

  return {slides, loading, error, empty, startIndex, markFailed, reload: load}
}
