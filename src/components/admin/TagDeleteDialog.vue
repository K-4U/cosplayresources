<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {captureHandledError} from '@/plugins/sentry'
import {useTagAdmin, type TagModelName, type TagUsage} from '@/composables/useTagAdmin'
import {useToastStore} from '@/stores/toast'
import type {TagRuleTag} from '@/utils/tagRules'

/** Deletes a tag after saying what uses it; a used tag can be merged into another one instead. */
const props = defineProps<{
  model: TagModelName
  tag: TagRuleTag | null
}>()
const emit = defineEmits<{ deleted: []; merge: [] }>()
const open = defineModel<boolean>({default: false})

const {t} = useI18n()
const toast = useToastStore()
const {loadUsage, deleteTag, usageLabel} = useTagAdmin(() => props.model)

const usage = ref<TagUsage | null>(null)
const deleting = ref(false)
const inUse = computed(() => !!usage.value && usage.value.items + usage.value.materials > 0)

watch(open, async (isOpen) => {
  if (!isOpen || !props.tag) return
  usage.value = null
  const {id} = props.tag
  try {
    const found = await loadUsage(id)
    if (props.tag?.id === id) usage.value = found
  } catch (err) {
    captureHandledError(err, {context: 'TagDeleteDialog.usage'})
    toast.error(t('admin.content.usage.failed'))
    open.value = false
  }
})

async function remove() {
  if (!props.tag) return
  deleting.value = true
  try {
    await deleteTag(props.tag.id)
    toast.success(t('admin.content.delete.tag.success'))
    open.value = false
  } catch (err) {
    captureHandledError(err, {context: 'TagDeleteDialog.delete'})
    toast.error(t('admin.content.delete.tag.failed'))
  } finally {
    deleting.value = false
    // Also after a failure: part of it may have been done.
    emit('deleted')
  }
}
</script>

<template>
  <v-dialog v-model="open" :aria-label="t('admin.content.delete.tag.title', {name: tag?.name ?? ''})" :persistent="deleting" max-width="520">
    <v-card>
      <v-card-title class="p-4 whitespace-normal">{{ t('admin.content.delete.tag.title', {name: tag?.name ?? ''}) }}</v-card-title>
      <v-card-text aria-live="polite">
        <v-progress-linear v-if="!usage" color="primary" indeterminate/>
        <p v-else class="m-0 text-sm">
          {{ inUse ? t('admin.content.delete.tag.used', {usage: usageLabel(usage)}) : t('admin.content.delete.tag.unused') }}
        </p>
      </v-card-text>
      <v-card-actions class="flex-wrap p-4 pt-0">
        <v-spacer/>
        <v-btn :disabled="deleting" prepend-icon="mdi:close" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn v-if="inUse" :disabled="deleting" prepend-icon="mdi:merge" @click="open = false; emit('merge')">{{ t('admin.content.merge.label') }}</v-btn>
        <v-btn :disabled="!usage" :loading="deleting" color="error" prepend-icon="mdi:delete-outline" @click="remove">{{ t('common.delete') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
