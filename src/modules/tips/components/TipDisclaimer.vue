<script lang="ts" setup>
/**
 * One quiet line on a tip: tips are written by members and nobody checks them, so using one is at your own risk. The
 * full wording is in the Terms (Liability); this only makes sure it is seen where the risk is.
 */
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
</script>

<template>
  <p class="m-0 flex items-start gap-2 text-xs text-medium-emphasis">
    <v-icon aria-hidden="true" class="mt-0.5 shrink-0" size="16">mdi:information-outline</v-icon>
    <span>
      {{ t('tips.disclaimer.label') }}
      <router-link class="font-medium text-primary underline underline-offset-4" to="/terms">{{ t('tips.disclaimer.link') }}</router-link>
    </span>
  </p>
</template>
