<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {FIELD_SPECS, SUGGESTIBLE_FIELDS} from '../storeFeedback'

/**
 * The editor's heads-up: an accepted suggestion changed the live store while this draft already had its own value for the
 * same fields, so the draft overrides them when it is published. Shown until the owner saves the draft.
 */
const props = defineProps<{
  /** The draft's payload keys (`DraftEntity.conflictFields`), e.g. `tagIds`, `name`. */
  fields: readonly string[]
}>()

const {t} = useI18n()

/** The person's words for each key: the suggestible field that writes it. */
const names = computed(() => props.fields
    .map(key => SUGGESTIBLE_FIELDS.find(field => FIELD_SPECS[field].payloadKey === key))
    .filter((field): field is NonNullable<typeof field> => !!field)
    .map(field => t(`stores.feedback.fields.${field}`)))
</script>

<template>
  <div v-if="names.length" class="mb-6 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm" role="status">
    <p class="m-0 font-bold">{{ t('stores.feedback.conflict.title', {fields: names.join(', ')}) }}</p>
    <p class="m-0 mt-0.5 text-xs text-medium-emphasis">{{ t('stores.feedback.conflict.text') }}</p>
  </div>
</template>
