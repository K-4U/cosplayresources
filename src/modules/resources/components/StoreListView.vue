<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {getAssetUrl} from '../../../utils/assetUrl'

const {t} = useI18n()

defineProps<{
  stores: Schema['Store']['type'][]
}>()
</script>

<template>
  <div class="d-flex flex-column gap-2">
    <v-card
        v-for="store in stores"
        :key="store.id"
        class="glass-card store-list-item"
        elevation="0"
        variant="flat"
    >
      <div class="d-flex align-center gap-4">
        <!-- Screenshot thumbnail or icon fallback -->
        <div class="store-thumb flex-shrink-0">
          <v-img
              v-if="store.screenshotKey"
              :src="getAssetUrl(store.screenshotKey)"
              class="h-100 w-100"
              cover
          >
            <template #error>
              <div class="d-flex align-center justify-center fill-height">
                <v-icon color="primary" size="20">mdi-web</v-icon>
              </div>
            </template>
          </v-img>
          <div v-else class="d-flex align-center justify-center fill-height">
            <v-icon color="primary" size="20">mdi-web</v-icon>
          </div>
        </div>

        <div class="flex-grow-1 min-w-0 py-3 pr-1">
          <div class="font-weight-bold text-body-1">{{ store.name }}</div>
          <div v-if="store.url" class="d-flex align-center gap-1 mt-1">
            <img
                v-if="store.faviconUrl"
                :src="store.faviconUrl"
                :alt="store.name ?? ''"
                class="favicon-img"
                @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
            <v-icon v-else size="12" color="medium-emphasis">mdi-web</v-icon>
            <a
                :href="store.url"
                class="text-primary text-caption text-decoration-none hover-underline"
                target="_blank"
                @click.stop
            >
              {{ store.url }}
            </a>
          </div>
          <p v-if="store.description" class="text-medium-emphasis text-body-2 mt-1 store-desc-clamp">
            {{ store.description }}
          </p>
        </div>

        <div class="d-flex gap-2 flex-shrink-0 pr-4">
          <v-btn
              :to="`/stores/${store.id}`"
              class="text-none font-weight-bold"
              color="primary"
              rounded="lg"
              size="small"
              variant="tonal"
          >
            {{ t('stores.details') }}
          </v-btn>
          <v-btn
              v-if="store.url"
              :href="store.url"
              color="medium-emphasis"
              icon="mdi-open-in-new"
              size="small"
              target="_blank"
              variant="text"
          />
        </div>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-thumb {
  width: 96px;
  height: 72px;
  background: rgba(var(--v-theme-primary), 0.08);
  border-radius: 8px 0 0 8px;
  overflow: hidden;
  flex-shrink: 0;
}

.store-list-item {
  transition: transform 0.15s ease;
  overflow: hidden;
}

.store-list-item:hover {
  transform: translateX(4px);
}

.hover-underline:hover {
  text-decoration: underline !important;
}

.favicon-img {
  width: 12px;
  height: 12px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
