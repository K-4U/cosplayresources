<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'Comment'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="module-card">
      <v-icon class="module-card-icon" size="28">mdi:account-group-outline</v-icon>
      <h2>{{ t('home.featureCommunityTitle') }}</h2>
      <p>{{ t('home.featureCommunityDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="module-card-link px-0" color="success" variant="text">
        {{ t('home.featureCommunityCta') }}
      </v-btn>
    </article>
  </Can>
</template>
