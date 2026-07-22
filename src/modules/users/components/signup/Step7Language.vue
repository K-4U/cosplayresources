<script lang="ts" setup>
import LanguageSelect from '../../../../components/ui/LanguageSelect.vue'
import type {AppLanguage} from '../../../../stores/settings'
import {useI18n} from 'vue-i18n'

defineProps<{
  language: AppLanguage
}>()

const emit = defineEmits<{
  'update:language': [value: AppLanguage]
}>()

const {t} = useI18n()
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:translate" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step7Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step7Subtitle') }}</div>
    </div>

    <LanguageSelect
        :hint="t('language.selectHint')"
        :label="t('language.selectLabel')"
        :model-value="language"
        @update:model-value="emit('update:language', $event)"
    />

    <div class="text-body-small text-medium-emphasis mt-4 text-center">
      {{ t('auth.signup.changeLaterHint') }}
    </div>
  </div>
</template>
