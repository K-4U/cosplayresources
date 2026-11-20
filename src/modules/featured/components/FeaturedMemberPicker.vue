<script lang="ts" setup>
import {computed, onBeforeUnmount, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useData} from '@/composables/useData'
import {captureHandledError} from '@/plugins/sentry'

type Profile = Schema['Profile']['type']

const MIN_QUERY_LENGTH = 2
const DEBOUNCE_MS = 300
const MAX_RESULTS = 10
const MAX_PAGES = 5

const props = defineProps<{
  id: string
  label: string
  /** Cognito sub of the picked member ('' when nobody is picked). */
  userId: string
  /** Saved display name of the member, shown while the profile itself is not loaded here. */
  name?: string
  error?: string
  disabled?: boolean
  /** Marks the field as required for assistive technology (the visible "(required)" is part of `label`). */
  required?: boolean
}>()

const emit = defineEmits<{
  /** Fired with the picked profile, or null when the selection is cleared. */
  pick: [profile: Profile | null]
}>()

const {t} = useI18n()
const client = useData()

const search = ref('')
const results = ref<Profile[]>([])
// A saved member is shown by its name snapshot until the admin searches again.
const selected = ref<Profile | null>(
    props.userId ? ({userId: props.userId, username: props.name ?? '', nickname: props.name ?? ''} as Profile) : null,
)
const loading = ref(false)

let timer: ReturnType<typeof setTimeout> | undefined
let requestId = 0

const hasQuery = computed(() => search.value.trim().length >= MIN_QUERY_LENGTH)

/** Includes the picked profile so the autocomplete can always render the selection. */
const items = computed(() => {
  const current = selected.value
  return current ? [current, ...results.value.filter(profile => profile.userId !== current.userId)] : results.value
})

const noDataText = computed(() =>
    hasQuery.value && !loading.value ? t('featured.admin.form.credit.member.empty') : t('featured.admin.form.credit.member.hint'),
)

/** Result count for screen readers, announced politely once a search has finished. */
const status = computed(() => {
  if (!hasQuery.value || loading.value) return ''
  const count = results.value.length
  return count === 0 ? t('featured.admin.form.credit.member.empty') : t('featured.admin.form.credit.member.found', {count}, count)
})

const displayName = (profile: Profile) => profile.nickname?.trim() || profile.username || profile.userId

// `contains` is case sensitive, so search the typed, lower-case and capitalised variants.
function searchVariants(query: string): string[] {
  const capitalised = query.charAt(0).toUpperCase() + query.slice(1)
  return [...new Set([query, query.toLowerCase(), capitalised])]
}

async function runSearch(query: string) {
  const current = ++requestId
  loading.value = true
  try {
    const variants = searchVariants(query)
    const filter = {or: variants.flatMap(value => [{username: {contains: value}}, {nickname: {contains: value}}])}
    const found: Profile[] = []
    let nextToken: string | null | undefined
    let pages = 0
    // Scan filters apply after the page limit, so keep paging until enough matches are collected.
    do {
      const page = await client.models.Profile.list({filter, limit: 1000, nextToken})
      if (page.errors?.length) throw new Error(page.errors[0]?.message)
      found.push(...page.data)
      nextToken = page.nextToken
      pages += 1
    } while (nextToken && found.length < MAX_RESULTS && pages < MAX_PAGES)
    if (current === requestId) results.value = found.slice(0, MAX_RESULTS)
  } catch (err) {
    captureHandledError(err, {context: 'FeaturedMemberPicker.search'})
    console.error('Member search failed:', err)
    if (current === requestId) results.value = []
  } finally {
    if (current === requestId) loading.value = false
  }
}

watch(search, (value) => {
  clearTimeout(timer)
  const query = value.trim()
  // The autocomplete writes the selected title into `search`; do not search for it.
  if (selected.value && query === displayName(selected.value)) return
  if (query.length < MIN_QUERY_LENGTH) {
    requestId += 1
    results.value = []
    loading.value = false
    return
  }
  timer = setTimeout(() => runSearch(query), DEBOUNCE_MS)
})

watch(() => props.userId, (value) => {
  if (!value) selected.value = null
}, {immediate: true})

function onSelect(profile: Profile | null) {
  selected.value = profile
  emit('pick', profile)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <v-autocomplete
      :id="id"
      v-model:search="search"
      :aria-required="required ? 'true' : undefined"
      :disabled="disabled"
      :error-messages="error"
      :hint="t('featured.admin.form.credit.member.hint')"
      :item-title="displayName"
      :items="items"
      :label="label"
      :loading="loading"
      :model-value="selected"
      :no-data-text="noDataText"
      autocomplete="off"
      clearable
      item-value="userId"
      no-filter
      persistent-hint
      return-object
      variant="outlined"
      @update:model-value="onSelect"
  >
    <template #item="{props: itemProps, item}">
      <v-list-item
          v-bind="itemProps"
          :subtitle="item.username ? `@${item.username}` : undefined"
          :title="displayName(item)"
          role="option"
      />
    </template>
  </v-autocomplete>
  <p aria-atomic="true" class="sr-only" data-testid="featured-member-status" role="status">{{ status }}</p>
</template>
