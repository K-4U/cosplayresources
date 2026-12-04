<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import LanguageSelect from '@/components/ui/LanguageSelect.vue'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import {useSettings} from '@/composables/useSettings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users/settings'

const {t} = useI18n()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)
</script>

<template>
  <SettingsGroup :hint="t('preferences.languageHint')" :title="t('preferences.language')">
    <LanguageSelect
        v-model="settings.language"
        :aria-label="t('preferences.language')"
        :hint="t('language.selectHint')"
        label=""
    />
  </SettingsGroup>
</template>
