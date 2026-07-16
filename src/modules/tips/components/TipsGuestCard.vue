<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'Tip'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="module-card module-card--primary">
      <v-icon class="module-card-icon" size="28">mdi:lightbulb-on-outline</v-icon>
      <h2>{{ t('home.featureTipsTitle') }}</h2>
      <p>{{ t('home.featureTipsDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="module-card-link px-0" color="secondary" to="/tips" variant="text">
        {{ t('home.featureTipsCta') }}
      </v-btn>
    </article>
  </Can>
</template>
