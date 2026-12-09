<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips'

const {t} = useI18n()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)
</script>

<template>
  <SettingsGroup :title="t('preferences.tip.creation')">
    <div class="flex items-center justify-between gap-3 rounded-lg border border-line p-4">
      <div class="flex items-center gap-3">
        <v-icon color="primary" icon="mdi:wizard-hat" size="22"/>
        <div>
          <div class="text-sm font-medium">{{ t('preferences.tip.wizard.label') }}</div>
          <div class="text-xs text-medium-emphasis">{{ t('preferences.tip.wizard.hint') }}</div>
        </div>
      </div>
      <v-switch
          :aria-label="t('preferences.tip.wizard.label')"
          role="switch"
          :model-value="!settings.wizardDisabled"
          color="primary"
          density="compact"
          hide-details
          @update:model-value="settings.wizardDisabled = !$event"
      />
    </div>
  </SettingsGroup>
</template>
