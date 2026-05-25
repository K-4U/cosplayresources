<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'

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
      <div class="d-flex align-center pa-4 gap-4">
        <div class="store-icon-square flex-shrink-0">
          <v-icon color="primary" size="20">mdi-web</v-icon>
        </div>
        <div class="flex-grow-1 min-w-0">
          <div class="font-weight-bold text-body-1">{{ store.name }}</div>
          <a
              v-if="store.url"
              :href="store.url"
              class="text-primary text-caption text-decoration-none hover-underline"
              target="_blank"
              @click.stop
          >
            {{ store.url }}
          </a>
          <p v-if="store.description" class="text-medium-emphasis text-body-2 mt-1 store-desc-clamp">
            {{ store.description }}
          </p>
        </div>
        <div class="d-flex gap-2 flex-shrink-0">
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
          ></v-btn>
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

.store-icon-square {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
}

.store-list-item {
  transition: transform 0.15s ease;
}

.store-list-item:hover {
  transform: translateX(4px);
}

.hover-underline:hover {
  text-decoration: underline !important;
}
</style>
