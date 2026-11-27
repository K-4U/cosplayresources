<script setup lang="ts">
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'

defineProps<{
  /** The materials this store sells. */
  tags: Schema['StoreTag']['type'][]
}>()

const {t} = useI18n()
</script>

<template>
  <div>
    <p class="m-0 mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-medium-emphasis uppercase">
      <v-icon size="16">mdi:package-variant-closed</v-icon>
      {{ t('stores.materialsHeading') }}
    </p>
    <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
      <li v-for="tag in tags" :key="tag.id">
        <v-chip size="small">{{ tag.name }}</v-chip>
      </li>
    </ul>
  </div>
</template>
