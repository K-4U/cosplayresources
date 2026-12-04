<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import EditorSection from '@/components/ui/EditorSection.vue'

defineProps<{
  /** One line per answer; a required one also shows whether it is filled in yet. */
  rows: { label: string; value: string; required?: boolean }[]
}>()

const {t} = useI18n()
</script>

<template>
  <EditorSection :title="t('common.overviewTitle')" icon="mdi:clipboard-text-outline" tape-from="lg" tape-seed="editor-overview">
    <dl class="m-0 flex flex-col gap-3 text-sm">
      <div v-for="row in rows" :key="row.label">
        <dt class="flex items-center gap-1.5 text-xs text-medium-emphasis">
          <v-icon v-if="row.required" :color="row.value ? 'success' : 'error'" size="14">{{ row.value ? 'mdi:check-circle' : 'mdi:circle-outline' }}</v-icon>
          {{ row.label }}
        </dt>
        <dd class="m-0 mt-0.5 font-medium break-words">{{ row.value || '—' }}</dd>
      </div>
    </dl>
  </EditorSection>
</template>
