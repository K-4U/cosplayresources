<script lang="ts" setup>
definePage({meta: {titleKey: 'footer.cookies'}})

import {useI18n} from 'vue-i18n'
import LegalPage from '@/components/legal/LegalPage.vue'
import {usePrivacySettings} from '@/composables/usePrivacySettings'

const {t} = useI18n()
const {open} = usePrivacySettings()
</script>

<template>
  <LegalPage doc="cookies">
    <v-btn color="primary" prepend-icon="mdi:shield-account-outline" @click="open()">
      {{ t('legal.cookies.privacySettings') }}
    </v-btn>
  </LegalPage>
</template>
