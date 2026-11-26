<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'Comment'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="relative flex min-h-48 flex-col border-r border-b border-line bg-surface p-6">
      <v-icon class="mb-2 text-primary" size="28">mdi:account-group-outline</v-icon>
      <h2 class="mb-2 font-heading text-[1.375rem] font-semibold text-on-surface">{{ t('home.featureCommunityTitle') }}</h2>
      <p class="mb-6 text-on-surface/60">{{ t('home.featureCommunityDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="mt-auto self-start px-0" color="success" variant="text">
        {{ t('home.featureCommunityCta') }}
      </v-btn>
    </article>
  </Can>
</template>
