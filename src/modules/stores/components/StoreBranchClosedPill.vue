<script setup lang="ts">
import {useI18n} from 'vue-i18n'

/** "Closed": a branch that is closed but stays on the list. Text and icon, never colour alone. */
const {t} = useI18n()
</script>

<template>
  <v-chip prepend-icon="mdi:store-off" size="x-small" variant="tonal">{{ t('stores.locations.closedPill') }}</v-chip>
</template>
