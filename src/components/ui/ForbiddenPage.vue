<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'

const {t, tm} = useI18n()
const router = useRouter()
const messages = tm('errors.forbidden.messages') as string[]
const message = messages[Math.floor(Math.random() * messages.length)]
</script>

<template>
  <v-container class="h-full flex items-center justify-center">
    <div class="text-center">
      <div class="text-[57px] leading-[64px] font-heading font-black text-medium-emphasis mb-2"
           style="font-size: 8rem !important; line-height: 1">
        403
      </div>
      <h1 class="text-[28px] leading-9 font-heading font-bold mb-2">{{ t('errors.forbidden.label') }}</h1>
      <p class="text-base text-medium-emphasis mb-8">{{ message }}</p>
      <div class="flex justify-center gap-3 flex-wrap">
        <v-btn color="primary" prepend-icon="mdi:home" to="/">
          {{ t('errors.go.home') }}
        </v-btn>
        <v-btn prepend-icon="mdi:arrow-left" @click="router.back()">
          {{ t('errors.go.back') }}
        </v-btn>
      </div>
    </div>
  </v-container>
</template>
