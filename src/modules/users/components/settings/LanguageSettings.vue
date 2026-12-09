<script lang="ts" setup>
import {ref} from 'vue'
import {updateUserAttributes} from 'aws-amplify/auth'
import {useI18n} from 'vue-i18n'
import LanguageSelect from '@/components/ui/LanguageSelect.vue'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import {useSettings} from '@/composables/useSettings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users'
import type {AppLanguage} from '@/plugins/i18n'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)
const toast = useToastStore()
const saving = ref(false)

async function changeLanguage(language: AppLanguage) {
  if (language === settings.language || saving.value) return
  saving.value = true
  try {
    await updateUserAttributes({userAttributes: {locale: language}})
    settings.language = language
  } catch (error) {
    captureHandledError(error, {context: 'LanguageSettings.changeLanguage'})
    toast.error(t('preferences.language.saveError'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SettingsGroup :hint="t('preferences.language.hint')" :title="t('preferences.language.label')">
    <LanguageSelect
        :model-value="settings.language"
        :disabled="saving"
        :aria-label="t('preferences.language.label')"
        :hint="t('language.select.hint')"
        label=""
        @update:model-value="changeLanguage"
    />
  </SettingsGroup>
</template>
