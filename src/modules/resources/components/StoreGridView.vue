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
  <v-row>
    <v-col
        v-for="store in stores"
        :key="store.id"
        cols="12" lg="3" md="4" sm="6"
    >
      <v-card
          class="glass-card h-100 d-flex flex-column store-card"
          elevation="0"
          variant="flat"
      >
        <v-img
            v-if="store.screenshotKey"
            :src="getAssetUrl(store.screenshotKey)"
            aspect-ratio="16/9"
            class="store-screenshot"
            cover
        >
          <template #placeholder>
            <div class="d-flex align-center justify-center fill-height">
              <v-progress-circular color="primary" indeterminate size="24"/>
            </div>
          </template>
          <template #error>
            <div class="screenshot-placeholder d-flex align-center justify-center">
              <v-icon color="primary" size="28">mdi-web</v-icon>
            </div>
          </template>
        </v-img>
        <div v-else class="screenshot-placeholder d-flex align-center justify-center">
          <v-icon color="primary" size="28">mdi-web</v-icon>
        </div>

        <v-card-item class="pa-4 pb-2">
          <v-card-title class="d-flex align-center gap-2 font-weight-bold text-body-1">
            <img
                v-if="store.faviconUrl"
                :src="store.faviconUrl"
                :alt="store.name ?? ''"
                class="favicon-img"
                @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
            {{ store.name }}
          </v-card-title>
          <v-card-subtitle class="text-primary text-caption">{{ store.url }}</v-card-subtitle>
        </v-card-item>
        <v-card-text class="pa-4 pt-0 flex-grow-1 text-medium-emphasis text-body-2 store-desc-clamp">
          {{ store.description || t('common.noDescription') }}
        </v-card-text>
        <v-card-actions class="pa-4 pt-0">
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
          <v-spacer/>
          <v-btn
              :href="store.url || undefined"
              color="medium-emphasis"
              icon="mdi-open-in-new"
              size="small"
              target="_blank"
              variant="text"
          />
        </v-card-actions>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.store-screenshot {
  border-radius: 0;
  flex-shrink: 0;
}

.screenshot-placeholder {
  height: 140px;
  background: rgba(var(--v-theme-primary), 0.06);
  flex-shrink: 0;
}

.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.store-card:hover {
  transform: translateY(-4px);
}

.favicon-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
