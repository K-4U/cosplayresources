<script lang="ts" setup>
/**
 * The three steps of turning on two-step verification: install an app, add the account (QR on a wide screen, an
 * "open in app" link and the typed key everywhere, because a phone cannot scan its own screen), enter the first code.
 * Cognito keeps ONE secret per user, so the same QR / key can be added to several devices before the code is verified.
 */
import {nextTick, onMounted, ref, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import QRCode from 'qrcode'
import {AUTHENTICATOR_APPS} from '@/config/authenticatorApps'
import {useTotp} from '@/modules/users/composables/useTotp'
import {TOTP_LENGTH, totpDigits} from '@/modules/users/utils/totp'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'

const emit = defineEmits<{
  done: []
  cancel: []
}>()

const {t} = useI18n()
const toast = useToastStore()
const {setup, loading, begin, confirm, cancelSetup} = useTotp()

const heading = useTemplateRef<HTMLElement>('heading')
const codeField = useTemplateRef<{focus?: () => void}>('codeField')
const qrDataUrl = ref('')
const preparing = ref(true)
const code = ref('')
const error = ref('')

async function prepare() {
  preparing.value = true
  error.value = ''
  try {
    const started = await begin()
    qrDataUrl.value = await QRCode.toDataURL(started.uri, {margin: 1, width: 200})
  } catch (err) {
    captureHandledError(err, {context: 'TotpEnrolSteps.begin'})
    error.value = t('preferences.security.totp.setupFailed')
  } finally {
    preparing.value = false
    await nextTick()
    heading.value?.focus()
  }
}

async function copyKey() {
  if (!setup.value) return
  try {
    await navigator.clipboard.writeText(setup.value.secret)
    toast.success(t('preferences.security.totp.keyCopied'))
  } catch (err) {
    captureHandledError(err, {context: 'TotpEnrolSteps.copyKey'})
  }
}

async function submit() {
  const digits = totpDigits(code.value)
  if (digits.length !== TOTP_LENGTH) {
    error.value = t('preferences.security.totp.codeLength', {count: TOTP_LENGTH})
    return
  }
  error.value = ''
  try {
    await confirm(digits)
    emit('done')
  } catch (err: any) {
    if (err?.name === 'CodeMismatchException' || err?.name === 'EnableSoftwareTokenMFAException') {
      error.value = t('preferences.security.totp.wrongCode')
      code.value = ''
      await nextTick()
      codeField.value?.focus?.()
    } else {
      captureHandledError(err, {context: 'TotpEnrolSteps.confirm'})
      error.value = t('preferences.security.totp.verifyFailed')
    }
  }
}

function cancel() {
  cancelSetup()
  emit('cancel')
}

onMounted(prepare)
</script>

<template>
  <div class="flex flex-col gap-6">
    <h2 id="totp-setup-title" ref="heading" class="m-0 text-2xl font-heading font-bold outline-none" tabindex="-1">
      {{ t('preferences.security.totp.setupTitle') }}
    </h2>

    <section :aria-labelledby="'totp-step-1'">
      <h3 id="totp-step-1" class="m-0 mb-2 text-base font-bold">{{ t('preferences.security.totp.step1') }}</h3>
      <p class="m-0 mb-2 text-sm text-medium-emphasis">{{ t('preferences.security.totp.appsHint') }}</p>
      <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
        <li v-for="app in AUTHENTICATOR_APPS" :key="app.id">
          <v-chip
              :href="app.url"
              append-icon="mdi:open-in-new"
              rel="noopener noreferrer"
              size="small"
              target="_blank"
              variant="tonal"
          >
            {{ app.name }}
            <span class="sr-only">{{ t('preferences.security.totp.opensNewTab') }}</span>
          </v-chip>
        </li>
      </ul>
    </section>

    <section aria-labelledby="totp-step-2">
      <h3 id="totp-step-2" class="m-0 mb-2 text-base font-bold">{{ t('preferences.security.totp.step2') }}</h3>
      <div v-if="preparing" aria-live="polite" class="flex items-center gap-3 text-sm text-medium-emphasis">
        <v-progress-circular color="primary" indeterminate size="20"/>
        <span>{{ t('preferences.security.totp.preparing') }}</span>
      </div>
      <div v-else-if="setup" class="flex flex-col gap-4 md:flex-row md:items-start">
        <!-- A phone cannot scan its own screen: the QR is for a second device, the link and the key work on this one. -->
        <img
            v-if="qrDataUrl"
            :alt="t('preferences.security.totp.qrAlt')"
            :src="qrDataUrl"
            class="hidden size-[200px] rounded-lg border border-line bg-white md:block"
            height="200"
            width="200"
        />
        <div class="flex min-w-0 flex-col gap-3">
          <v-btn :href="setup.uri" prepend-icon="mdi:cellphone-key">
            {{ t('preferences.security.totp.openInApp') }}
          </v-btn>
          <p class="m-0 text-sm text-medium-emphasis md:hidden">{{ t('preferences.security.totp.openInAppHint') }}</p>
          <div>
            <div class="text-xs font-bold tracking-wider uppercase text-medium-emphasis">
              {{ t('preferences.security.totp.manualKey') }}
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-2">
              <code class="select-all break-all rounded-lg border border-line bg-background px-3 py-2 text-sm">{{ setup.groupedSecret }}</code>
              <v-btn :aria-label="t('preferences.security.totp.copyKey')" icon="mdi:content-copy" size="small" variant="text" @click="copyKey"/>
            </div>
          </div>
          <p class="m-0 text-sm text-medium-emphasis">{{ t('preferences.security.totp.moreDevices') }}</p>
        </div>
      </div>
      <div v-else class="flex flex-wrap items-center gap-3">
        <p class="m-0 text-sm text-error" role="alert">{{ error }}</p>
        <v-btn prepend-icon="mdi:refresh" @click="prepare">{{ t('preferences.security.totp.retry') }}</v-btn>
      </div>
    </section>

    <section aria-labelledby="totp-step-3">
      <h3 id="totp-step-3" class="m-0 mb-2 text-base font-bold">{{ t('preferences.security.totp.step3') }}</h3>
      <!-- The field's own message is visual; this makes the failure heard. -->
      <div class="sr-only" role="alert">{{ setup ? error : '' }}</div>
      <v-form @submit.prevent="submit">
        <v-text-field
            ref="codeField"
            v-model="code"
            :disabled="preparing || !setup"
            :error-messages="setup && error ? [error] : []"
            :label="t('preferences.security.totp.codeLabel')"
            :maxlength="TOTP_LENGTH + 1"
            autocomplete="one-time-code"
            inputmode="numeric"
            pattern="[0-9]*"
            prepend-inner-icon="mdi:shield-key-outline"
            variant="outlined"
        />
        <div class="mt-2 flex flex-wrap justify-end gap-2">
          <v-btn variant="text" @click="cancel">{{ t('common.cancel') }}</v-btn>
          <v-btn :disabled="preparing || !setup" :loading="loading" color="primary" prepend-icon="mdi:shield-check-outline" type="submit">
            {{ t('preferences.security.totp.turnOn') }}
          </v-btn>
        </div>
      </v-form>
    </section>
  </div>
</template>
