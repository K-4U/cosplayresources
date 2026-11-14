<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'Store'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="module-card">
      <v-icon class="module-card-icon" size="28">mdi:storefront-outline</v-icon>
      <h2>{{ t('home.featureStoresTitle') }}</h2>
      <p>{{ t('home.featureStoresDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="module-card-link px-0" color="primary" to="/stores" variant="text">
        {{ t('home.featureStoresCta') }}
      </v-btn>
    </article>
  </Can>
</template>
