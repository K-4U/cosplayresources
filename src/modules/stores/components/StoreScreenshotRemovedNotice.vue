<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

/** For the owner and staff: the website screenshot was removed, and why. Visitors just see a store without a preview. */
defineProps<{
  store: {
    screenshotRemovedReason?: string | null
  }
}>()

const {t} = useI18n()
</script>

<template>
  <v-alert type="info" variant="tonal" icon="mdi:image-off-outline">
    {{ t('stores.screenshotRemoval.banner', {reason: store.screenshotRemovedReason ? t(`stores.screenshotRemoval.reasons.${store.screenshotRemovedReason}`) : ''}) }}
  </v-alert>
</template>
