<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import type {ViewMode} from '@/types/viewMode'

defineProps<{
  /** Names the choice for screen readers, e.g. "Tips layout". */
  label: string
}>()

const viewMode = defineModel<ViewMode>({required: true})

const {t} = useI18n()

const options = [
  {value: 'grid', icon: 'mdi:view-grid-outline', titleKey: 'preferences.view.mode.grid.label', hintKey: 'preferences.view.mode.grid.hint'},
  {value: 'list', icon: 'mdi:view-list-outline', titleKey: 'preferences.view.mode.list.label', hintKey: 'preferences.view.mode.list.hint'},
] as const
</script>

<template>
  <v-row :aria-label="label" role="radiogroup">
    <v-col v-for="option in options" :key="option.value" cols="12" sm="6">
      <SelectableOptionCard
          :icon="option.icon"
          :selected="viewMode === option.value"
          :subtitle="t(option.hintKey)"
          :title="t(option.titleKey)"
          @select="viewMode = option.value"
      />
    </v-col>
  </v-row>
</template>
