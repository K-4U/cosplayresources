<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SectionCard from '@/components/layout/SectionCard.vue'
import type {SettingsTab} from '@/modules/settingsEntries'

defineProps<{ tab: SettingsTab }>()

const {t} = useI18n()
</script>

<template>
  <SectionCard :icon="tab.icon" :tape-seed="`preferences-${tab.slug}`" :title="t(tab.titleKey)">
    <div class="flex flex-col gap-6">
      <template v-for="(entry, index) in tab.entries" :key="index">
        <hr v-if="index > 0" class="m-0 border-0 border-t-2 border-dashed border-line">
        <component :is="entry.component"/>
      </template>
    </div>
  </SectionCard>
</template>
