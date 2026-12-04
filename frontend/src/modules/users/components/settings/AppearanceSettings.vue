<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import {useSettings} from '@/composables/useSettings'
import type {ThemeMode} from '@/modules/users/settings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users/settings'

const {t} = useI18n()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)

const themeModeOptions = computed<Array<{value: ThemeMode; title: string; icon: string; subtitle?: string}>>(() => [
  {value: 'auto', title: t('preferences.themeAuto'), icon: 'mdi:theme-light-dark', subtitle: t('preferences.themeAutoHint')},
  {value: 'light', title: t('preferences.themeLight'), icon: 'mdi:white-balance-sunny'},
  {value: 'dark', title: t('preferences.themeDark'), icon: 'mdi:moon-waning-crescent'},
])
</script>

<template>
  <SettingsGroup :title="t('preferences.appearance')">
    <v-row :aria-label="t('preferences.themeLabel')" role="radiogroup">
      <v-col v-for="opt in themeModeOptions" :key="opt.value" cols="12" sm="4">
        <SelectableOptionCard
            :icon="opt.icon"
            :selected="settings.themeMode === opt.value"
            :subtitle="opt.subtitle"
            :title="opt.title"
            @select="settings.themeMode = opt.value"
        />
      </v-col>
    </v-row>
  </SettingsGroup>
</template>
