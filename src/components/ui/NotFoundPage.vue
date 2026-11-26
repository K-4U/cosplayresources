<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

const {t, tm} = useI18n()
const messages = tm('errors.notFoundMessages') as string[]
const message = messages[Math.floor(Math.random() * messages.length)]
</script>

<template>
  <v-container class="h-full flex items-center justify-center">
    <div class="text-center">
      <div class="text-[57px] leading-[64px] font-heading font-black text-medium-emphasis mb-2"
           style="font-size: 8rem !important; line-height: 1">
        404
      </div>
      <h1 class="text-[28px] leading-9 font-heading font-bold mb-2">{{ t('errors.notFound') }}</h1>
      <p class="text-base text-medium-emphasis mb-8">{{ message }}</p>
      <div class="flex justify-center gap-3 flex-wrap">
        <v-btn color="primary" prepend-icon="mdi:home" to="/">
          {{ t('errors.goHome') }}
        </v-btn>
        <v-btn prepend-icon="mdi:arrow-left" variant="tonal" @click="$router.back()">
          {{ t('errors.goBack') }}
        </v-btn>
      </div>
    </div>
  </v-container>
</template>
