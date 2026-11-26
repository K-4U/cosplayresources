<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'

const {t} = useI18n()
const permission = {action: 'read', subject: 'Tip'} as const
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
    <article class="relative col-span-2 flex min-h-48 flex-col border-r border-b border-line bg-surface p-6 max-sm:col-span-1">
      <v-icon class="mb-2 text-primary" size="28">mdi:lightbulb-on-outline</v-icon>
      <h2 class="mb-2 font-heading text-[1.375rem] font-semibold text-on-surface">{{ t('home.featureTipsTitle') }}</h2>
      <p class="mb-6 text-on-surface/60">{{ t('home.featureTipsDesc') }}</p>
      <v-btn append-icon="mdi:arrow-right" class="mt-auto self-start px-0" color="secondary" to="/tips" variant="text">
        {{ t('home.featureTipsCta') }}
      </v-btn>
    </article>
  </Can>
</template>
