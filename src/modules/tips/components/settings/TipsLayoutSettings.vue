<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import ViewModeOptions from '@/components/settings/ViewModeOptions.vue'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips'

const {t} = useI18n()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)
</script>

<template>
  <SettingsGroup :hint="t('preferences.tips.layout.hint')" :title="t('preferences.tips.layout.label')">
    <ViewModeOptions v-model="settings.viewMode" :label="t('preferences.tips.layout.label')"/>
  </SettingsGroup>
</template>
