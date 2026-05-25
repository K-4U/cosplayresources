<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()

defineProps<{
  tips: Schema['Tip']['type'][]
}>()
</script>

<template>
  <v-row>
    <v-col
        v-for="tip in tips"
        :key="tip.id"
        cols="12" lg="3" md="4" sm="6"
    >
      <v-card
          :to="`/tips/${tip.id}`"
          class="glass-card h-100 d-flex flex-column tip-card"
          elevation="0"
          variant="flat"
      >
        <v-card-item class="pa-6 pb-2">
          <v-card-title class="text-h6 font-weight-bold text-wrap">{{ tip.title }}</v-card-title>
        </v-card-item>
        <v-card-text class="pa-6 pt-0 flex-grow-1">
          <p
              class="text-medium-emphasis tip-content-clamp"
          >
            {{ tip.content }}
          </p>
        </v-card-text>
        <v-card-actions class="pa-6 pt-0">
          <v-btn
              class="text-none font-weight-bold"
              color="primary"
              rounded="lg"
              size="small"
              variant="tonal"
          >
            {{ t('tips.readMore') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.tip-content-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tip-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.tip-card:hover {
  transform: translateY(-4px);
}
</style>
