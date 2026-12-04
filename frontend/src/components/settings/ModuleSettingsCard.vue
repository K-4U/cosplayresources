<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import EditorSection from '@/components/ui/EditorSection.vue'
import type {AppModule, ModuleSettingsEntry} from '@/modules/types'

const props = defineProps<{
  module: AppModule
  /** Tapes the card to the page; leave out for cards that hang on the one above. */
  tapeSeed?: string
  /** Tape only from this breakpoint up (for a top card that is not the first once the columns stack). */
  tapeFrom?: 'md' | 'lg'
  /** Entries the user is allowed to see (already filtered by ability). */
  entries: readonly ModuleSettingsEntry[]
}>()

const {t} = useI18n()

const title = computed(() => {
  const key = props.module.settingsTitleKey ?? props.module.i18nKey
  return key ? t(key) : props.module.slug
})
</script>

<template>
  <EditorSection :icon="module.icon ?? 'mdi:cog'" :tape-from="tapeFrom" :tape-seed="tapeSeed" :title="title">
    <div class="flex flex-col gap-6">
      <template v-for="(entry, index) in entries" :key="index">
        <hr v-if="index > 0" class="m-0 border-0 border-t-2 border-dashed border-line">
        <component :is="entry.component"/>
      </template>
    </div>
  </EditorSection>
</template>
