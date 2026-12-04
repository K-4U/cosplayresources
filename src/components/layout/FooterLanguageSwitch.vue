<script lang="ts" setup>
/**
 * EN | NL: a two-segment pill with the same round-ended look as the theme switch. It writes the same Users setting as the
 * Preferences page (one source), so both stay in step. Each segment is named in its own language.
 */
import {useI18n} from 'vue-i18n'
import {useUserPreferences} from '@/modules/users/composables/useUserPreferences'
import {normalizeLanguage, type AppLanguage} from '@/modules/users/settings'

const {t} = useI18n()
const {settings} = useUserPreferences()

const options: Array<{value: AppLanguage; short: string; nameKey: string}> = [
  {value: 'en', short: 'EN', nameKey: 'footer.languageEnglish'},
  {value: 'nl', short: 'NL', nameKey: 'footer.languageDutch'},
]

const segmentClass = 'inline-flex min-h-11 min-w-12 cursor-pointer items-center justify-center rounded-full border px-3 text-sm font-bold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <div :aria-label="t('footer.language')" class="inline-flex items-center gap-0.5 rounded-full border border-line-strong bg-background p-0.5" role="group">
    <button
        v-for="option in options"
        :key="option.value"
        :aria-pressed="normalizeLanguage(settings.language) === option.value"
        :class="[
          segmentClass,
          normalizeLanguage(settings.language) === option.value
            ? 'border-primary bg-primary/15 text-primary-darken-1'
            : 'border-transparent bg-transparent text-medium-emphasis hover:text-primary',
        ]"
        :lang="option.value"
        type="button"
        @click="settings.language = option.value"
    >
      <span aria-hidden="true">{{ option.short }}</span>
      <span class="sr-only">{{ t(option.nameKey) }}</span>
    </button>
  </div>
</template>
