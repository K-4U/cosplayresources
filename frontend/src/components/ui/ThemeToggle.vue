<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

defineProps<{ dark: boolean }>()
defineEmits<{ toggle: [] }>()

const {t} = useI18n()
</script>

<template>
  <!-- A pill with a sun and a moon at its ends; the round thumb slides over the current one and swaps icon. -->
  <button
      :aria-checked="dark"
      :aria-label="t('userMenu.darkMode')"
      class="relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-background p-0 transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      role="switch"
      type="button"
      @click="$emit('toggle')"
  >
    <v-icon class="absolute left-1.5 text-medium-emphasis" size="14">mdi:white-balance-sunny</v-icon>
    <v-icon class="absolute right-1.5 text-medium-emphasis" size="14">mdi:weather-night</v-icon>

    <span
        :class="dark ? 'translate-x-6' : 'translate-x-0'"
        class="absolute top-[3px] left-[3px] flex size-5 items-center justify-center rounded-full border border-line-strong bg-card transition-transform duration-200 motion-reduce:transition-none"
    >
      <v-icon
          :class="dark ? '-rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'"
          class="absolute transition duration-200 motion-reduce:transition-none"
          color="warning"
          size="14"
      >mdi:white-balance-sunny</v-icon>
      <v-icon
          :class="dark ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-50 opacity-0'"
          class="absolute transition duration-200 motion-reduce:transition-none"
          color="primary"
          size="14"
      >mdi:weather-night</v-icon>
    </span>
  </button>
</template>
