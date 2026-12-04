<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
const appTitleParts = computed(() => {
  const [primary, ...rest] = t('common.appTitle').split(' ')
  return {primary, rest: rest.join(' ')}
})
</script>

<template>
  <div class="relative w-full min-h-screen overflow-hidden">
    <div class="flex items-center justify-center min-h-screen">
      <v-card
          class="text-center p-12"
          max-width="520"
          width="100%"
      >
        <div class="mb-6">
          <v-icon
              class="animate-[maintenance-float_3s_ease-in-out_infinite]"
              color="primary"
              icon="mdi:wrench-clock"
              size="72"
          />
        </div>

        <div class="text-[28px] leading-9 font-heading font-black mb-2">
          <span class="text-primary">{{ appTitleParts.primary }}</span> {{ appTitleParts.rest }}
        </div>

        <v-divider class="my-6"/>

        <div class="text-[22px] leading-7 font-heading font-bold mb-3">
          {{ t('maintenance.title') }}
        </div>
        <div class="text-base text-medium-emphasis">
          {{ t('maintenance.message') }}
        </div>

        <div class="mt-8 text-xs text-medium-emphasis">
          <v-icon class="mr-1" color="primary" icon="mdi:heart" size="12"/>
          {{ t('maintenance.gratitude') }}
        </div>
      </v-card>
    </div>
  </div>
</template>

<style>
/* Keyframes cannot be expressed as Tailwind utilities; the animation itself is the arbitrary-value class above. */
@keyframes maintenance-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}
</style>
