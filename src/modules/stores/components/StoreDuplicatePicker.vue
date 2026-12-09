<script lang="ts" setup>
import {onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useData} from '@/composables/useData'
import {PUBLISHED_FILTER} from '@/drafts/published'
import {captureHandledError} from '@/plugins/sentry'
import {listAll} from '@/utils/listAll'

const props = defineProps<{
  /** The store being reported: it cannot be a duplicate of itself. */
  targetId: string
}>()

/** The id of the store this one duplicates. */
const selected = defineModel<string | null>({default: null})

const {t} = useI18n()
const client = useData()
const options = ref<{ id: string; name: string }[]>([])
const loading = ref(true)
const failed = ref(false)

// Read when the picker appears (the person chose "duplicate"), not with the page: most visitors never get here.
onMounted(async () => {
  try {
    const {items, errors} = await listAll<{ id: string; name?: string | null; deletedAt?: string | null }>(token =>
        (client.models.Store as any).list({filter: PUBLISHED_FILTER, selectionSet: ['id', 'name', 'deletedAt'], limit: 1000, nextToken: token ?? undefined}))
    failed.value = errors.length > 0
    options.value = items
        .filter(store => store.id !== props.targetId && !store.deletedAt && store.name)
        .map(store => ({id: store.id, name: store.name as string}))
        .sort((a, b) => a.name.localeCompare(b.name))
  } catch (error) {
    failed.value = true
    captureHandledError(error, {context: 'StoreDuplicatePicker.load'})
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <v-autocomplete
      v-model="selected"
      :error-messages="failed ? t('stores.feedback.report.duplicate.loadFailed') : undefined"
      :items="options"
      :label="`${t('stores.feedback.report.duplicate.of')} *`"
      :loading="loading"
      :no-data-text="t('stores.feedback.report.duplicate.none')"
      class="mb-3"
      clearable
      hide-details="auto"
      item-title="name"
      item-value="id"
      variant="outlined"
  />
</template>
