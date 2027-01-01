<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {captureHandledError} from '@/plugins/sentry'
import {useTagAdmin, type TagModelName, type TagUsage} from '@/composables/useTagAdmin'
import {useToastStore} from '@/stores/toast'
import type {TagRuleCategory, TagRuleTag} from '@/utils/tagRules'

/** Replaces a tag by another one everywhere. Opened from the tag's menu, or with both tags filled in after a name clash. */
const props = defineProps<{
  model: TagModelName
  source: TagRuleTag | null
  /** The tag to merge into, when that is already known. */
  target?: TagRuleTag | null
  tags: TagRuleTag[]
  categories: TagRuleCategory[]
}>()
const emit = defineEmits<{ merged: [] }>()
const open = defineModel<boolean>({default: false})

const {t} = useI18n()
const toast = useToastStore()
const {loadUsage, mergeTags, usageLabel} = useTagAdmin(() => props.model)

const targetId = ref<string | null>(null)
const usage = ref<TagUsage | null>(null)
const merging = ref(false)

function labelOf(tag: TagRuleTag) {
  const category = props.categories.find(({id}) => id === tag.categoryId)
  return category ? `${category.name}: ${tag.name}` : tag.name
}

const options = computed(() => props.tags
    .filter(tag => tag.id !== props.source?.id)
    .map(tag => ({title: labelOf(tag), value: tag.id}))
    .sort((a, b) => a.title.localeCompare(b.title)))
const targetLabel = computed(() => options.value.find(option => option.value === targetId.value)?.title)
const sourceLabel = computed(() => props.source ? labelOf(props.source) : '')

const summary = computed(() => {
  if (!targetLabel.value || !usage.value) return ''
  const names = {source: sourceLabel.value, target: targetLabel.value}
  return usage.value.items || usage.value.materials
      ? t('admin.content.merge.summary', {...names, usage: usageLabel(usage.value)})
      : t('admin.content.merge.summaryUnused', names)
})

watch(open, async (isOpen) => {
  if (!isOpen || !props.source) return
  targetId.value = props.target?.id ?? null
  usage.value = null
  const {id} = props.source
  try {
    const found = await loadUsage(id)
    if (props.source?.id === id) usage.value = found
  } catch (err) {
    captureHandledError(err, {context: 'TagMergeDialog.usage'})
    toast.error(t('admin.content.usage.failed'))
    open.value = false
  }
})

async function merge() {
  if (!props.source || !targetId.value) return
  merging.value = true
  try {
    await mergeTags(props.source.id, targetId.value)
    toast.success(t('admin.content.merge.success'))
    open.value = false
  } catch (err) {
    captureHandledError(err, {context: 'TagMergeDialog.merge'})
    toast.error(t('admin.content.merge.failed'))
  } finally {
    merging.value = false
    // Also after a failure: part of it may have been done.
    emit('merged')
  }
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('admin.content.merge.title', {name: sourceLabel})" :persistent="merging" max-width="520">
    <v-card>
      <v-card-title class="p-4 whitespace-normal">{{ t('admin.content.merge.title', {name: sourceLabel}) }}</v-card-title>
      <v-card-text class="flex flex-col gap-4">
        <v-autocomplete
            v-model="targetId"
            :disabled="merging"
            :items="options"
            :label="t('admin.content.merge.target')"
            hide-details
            variant="outlined"
        />
        <v-progress-linear v-if="!usage" color="primary" indeterminate/>
        <p aria-live="polite" class="m-0 text-sm">{{ summary }}</p>
      </v-card-text>
      <v-card-actions class="flex-wrap p-4 pt-0">
        <v-spacer/>
        <v-btn :disabled="merging" prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn :disabled="!summary" :loading="merging" color="error" prepend-icon="mdi:merge" @click="merge">
          {{ t('admin.content.merge.confirm', {name: source?.name ?? ''}) }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
