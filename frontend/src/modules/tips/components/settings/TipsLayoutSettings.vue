<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import ViewModeOptions from '@/components/settings/ViewModeOptions.vue'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips/settings'

const {t} = useI18n()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)
</script>

<template>
  <SettingsGroup :hint="t('preferences.tipsLayoutHint')" :title="t('preferences.tipsLayout')">
    <ViewModeOptions v-model="settings.viewMode" :label="t('preferences.tipsLayout')"/>
  </SettingsGroup>
</template>
