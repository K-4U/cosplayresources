<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import ViewModeOptions from '@/components/settings/ViewModeOptions.vue'
import {useSettings} from '@/composables/useSettings'
import {STORES_MODULE_KEY, STORES_SETTINGS} from '@/modules/stores/settings'

const {t} = useI18n()
const settings = useSettings(STORES_MODULE_KEY, STORES_SETTINGS)
</script>

<template>
  <SettingsGroup :hint="t('preferences.storesLayoutHint')" :title="t('preferences.storesLayout')">
    <ViewModeOptions v-model="settings.viewMode" :label="t('preferences.storesLayout')"/>
  </SettingsGroup>
</template>
