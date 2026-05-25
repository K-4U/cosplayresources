<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'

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
        <v-card-item class="pa-5 pb-2">
          <template #prepend>
            <div class="store-icon-square mr-3">
              <v-icon color="primary" size="22">mdi-web</v-icon>
            </div>
          </template>
          <v-card-title class="font-weight-bold text-body-1">{{ store.name }}</v-card-title>
          <v-card-subtitle class="text-primary text-caption">{{ store.url }}</v-card-subtitle>
        </v-card-item>
        <v-card-text class="pa-5 pt-0 flex-grow-1 text-medium-emphasis text-body-2 store-desc-clamp">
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
          <v-spacer></v-spacer>
          <v-btn
              :href="store.url || undefined"
              color="medium-emphasis"
              icon="mdi-open-in-new"
              size="small"
              target="_blank"
              variant="text"
          ></v-btn>
        </v-card-actions>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-icon-square {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.store-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.store-card:hover {
  transform: translateY(-4px);
}
</style>
