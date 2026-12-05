<script setup lang="ts">
import {useI18n} from 'vue-i18n'

/** "Closed": a closed store shown in a list or in the search results. Text and icon, never colour alone. */
const {t} = useI18n()
</script>

<template>
  <v-chip prepend-icon="mdi:store-off" size="x-small" variant="tonal">{{ t('stores.closed.pill') }}</v-chip>
</template>
