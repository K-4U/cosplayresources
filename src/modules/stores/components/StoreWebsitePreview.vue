<script setup lang="ts">
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '@/utils/assetUrl'

defineProps<{
  store: Schema['Store']['type']
}>()

const {t} = useI18n()
</script>

<template>
  <section>
    <h2 class="m-0 mb-3 text-2xl font-heading font-bold">{{ t('stores.websitePreview') }}</h2>

    <!-- Browser-window frame around the screenshot. -->
    <div class="overflow-hidden rounded-lg border border-line bg-background/40">
      <div class="flex h-9 items-center gap-2 border-b border-line bg-line/40 px-3.5">
        <div aria-hidden="true" class="flex gap-1.5">
          <span class="size-2.5 rounded-full bg-line-strong"/>
          <span class="size-2.5 rounded-full bg-line-strong"/>
          <span class="size-2.5 rounded-full bg-line-strong"/>
        </div>
        <div class="mx-auto flex h-6 max-w-sm min-w-0 flex-1 items-center justify-center rounded border border-line bg-surface px-3 font-mono text-[11px] text-medium-emphasis">
          <span class="truncate">{{ store.url }}</span>
        </div>
      </div>

      <v-img :src="getAssetUrl(store.screenshotKey)" aspect-ratio="16/9" cover>
        <template #error>
          <div class="flex h-full items-center justify-center gap-2 p-6 text-medium-emphasis">
            <v-icon size="18">mdi:image-broken-variant</v-icon>
            {{ t('stores.previewUnavailable') }}
          </div>
        </template>
      </v-img>
    </div>
  </section>
</template>
