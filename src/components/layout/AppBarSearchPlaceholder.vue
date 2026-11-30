<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

// Placeholder only: the field is visible in local development but does nothing yet (no search is wired up).
const {t} = useI18n()
</script>

<template>
  <form class="w-32 min-[1280px]:w-56" role="search" @submit.prevent>
    <v-text-field
        :aria-label="t('common.search')"
        :placeholder="t('common.search')"
        density="compact"
        hide-details
        prepend-inner-icon="mdi:magnify"
        type="search"
        variant="outlined"
    />
  </form>
</template>
