<script lang="ts" setup>
// @level L3-Humble
/**
 * Shown where an account is created (email sign-up, and the profile step after Google / Discord): the terms and the privacy
 * statement are put in front of the person, and they confirm the minimum age. Both links open in a new tab so a half-filled
 * form is never lost.
 */
import {useI18n} from 'vue-i18n'
import {MINIMUM_AGE} from '@/config/legal'

const confirmed = defineModel<boolean>('confirmed', {required: true})

defineProps<{
  errorMessage?: string
}>()

const {t} = useI18n()
</script>

<template>
  <div class="flex flex-col gap-1">
    <v-checkbox
        v-model="confirmed"
        :error-messages="errorMessage"
        :label="t('auth.agreement.ageLabel', {age: MINIMUM_AGE})"
        color="primary"
        density="compact"
        hide-details="auto"
    />
    <p class="m-0 text-xs text-medium-emphasis">
      {{ t('auth.agreement.intro') }}
      <a class="font-medium whitespace-nowrap text-primary underline underline-offset-4" href="/terms" rel="noopener" target="_blank">{{ t('footer.terms') }}<span class="sr-only"> {{ t('footer.opensInNewTab') }}</span></a>
      {{ t('auth.agreement.and') }}
      <a class="font-medium whitespace-nowrap text-primary underline underline-offset-4" href="/privacy" rel="noopener" target="_blank">{{ t('footer.privacy.label') }}<span class="sr-only"> {{ t('footer.opensInNewTab') }}</span></a>{{ t('auth.agreement.end') }}
    </p>
  </div>
</template>
