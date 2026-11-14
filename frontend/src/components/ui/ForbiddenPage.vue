<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'

const {t, tm} = useI18n()
const router = useRouter()
const messages = tm('errors.forbiddenMessages') as string[]
const message = messages[Math.floor(Math.random() * messages.length)]
</script>

<template>
  <v-container class="fill-height d-flex align-center justify-center">
    <div class="text-center">
      <div class="text-display-large font-weight-black text-medium-emphasis mb-2"
           style="font-size: 8rem !important; line-height: 1">
        403
      </div>
      <h1 class="text-headline-medium font-weight-bold mb-2">{{ t('errors.forbidden') }}</h1>
      <p class="text-body-large text-medium-emphasis mb-8">{{ message }}</p>
      <div class="d-flex justify-center ga-3 flex-wrap">
        <v-btn color="primary" prepend-icon="mdi:home" to="/">
          {{ t('errors.goHome') }}
        </v-btn>
        <v-btn prepend-icon="mdi:arrow-left" variant="tonal" @click="router.back()">
          {{ t('errors.goBack') }}
        </v-btn>
      </div>
    </div>
  </v-container>
</template>
