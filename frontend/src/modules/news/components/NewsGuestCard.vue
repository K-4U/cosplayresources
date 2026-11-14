<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'News'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="module-card">
      <v-icon class="module-card-icon" size="28">mdi:newspaper-variant-outline</v-icon>
      <h2>{{ t('home.featureNewsTitle') }}</h2>
      <p>{{ t('home.featureNewsDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="module-card-link px-0" color="warning" to="/news" variant="text">
        {{ t('home.featureNewsCta') }}
      </v-btn>
    </article>
  </Can>
</template>
