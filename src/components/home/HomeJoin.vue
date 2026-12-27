<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {BETA} from '@amplify/modules/generic/shared/config'
import WashiTape from '@/components/ui/WashiTape.vue'

/** What an account adds to browsing, with the way to get one. */
const {t} = useI18n()
</script>

<template>
  <section aria-labelledby="home-join-title" class="relative">
    <WashiTape seed="home-join"/>
    <v-card class="flex flex-col items-start justify-between gap-6 p-6 md:flex-row md:items-center md:p-8" variant="flat">
      <div>
        <h2 id="home-join-title" class="mt-0 mb-2 font-heading text-2xl font-bold text-on-surface">{{ t('home.join.title') }}</h2>
        <p class="m-0 max-w-[60ch] text-medium-emphasis">{{ t('home.join.text') }}<template v-if="BETA">{{ ' ' }}{{ t('auth.invite.betaNote') }}</template></p>
      </div>
      <v-btn class="shrink-0" prepend-icon="mdi:account-plus-outline" to="/signup">{{ BETA ? t('auth.invite.have') : t('home.createAccount') }}</v-btn>
    </v-card>
  </section>
</template>
