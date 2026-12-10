<!-- @level L2-Controller -->
<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {findAuthProviderByKey, getEnabledAuthProviders} from '@amplify/modules/users/auth/auth-providers'
import {captureHandledError} from '@/plugins/sentry'

// 'password' or a provider registry key (see amplify/modules/users/auth/auth-providers.ts)
type LinkedMethodKey = string

interface LinkedMethodRow {
  key: LinkedMethodKey
  label: string
  icon: string
  connected: boolean
  showAction: boolean
  actionLabel: string
  actionAriaLabel: string
  actionDisabled: boolean
}

const {t} = useI18n()
const toast = useToastStore()
const {user, hasPassword, loading, signInWithProvider} = useAuth()
const {beginConnectProvider} = useAccountLinking()

const actionLoading = ref<LinkedMethodKey | null>(null)

const linkedProviderNames = computed(() => new Set(
    (user.value?.identities ?? [])
        .flatMap(identity => [identity.providerName, identity.providerType])
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .map(value => value.toLowerCase()),
))


function getStatusLabel(connected: boolean) {
  return connected
      ? t('preferences.linkedAccounts.connected')
      : t('preferences.linkedAccounts.notConnected')
}

const methods = computed<LinkedMethodRow[]>(() => ([
  {key: 'password', label: t('preferences.linkedAccounts.methods.password'), icon: 'mdi:lock-outline', connected: hasPassword.value},
  ...getEnabledAuthProviders().map(provider => ({
    key: provider.key,
    label: provider.label,
    icon: provider.icon,
    connected: linkedProviderNames.value.has(provider.key),
  })),
]).map(({key, label, icon, connected}) => ({
  key,
  label,
  icon,
  connected,
  // The password is managed in the card above on the same page, so it has no button here.
  showAction: key !== 'password' && !connected,
  actionLabel: t('preferences.linkedAccounts.connect.label'),
  actionAriaLabel: t('preferences.linkedAccounts.connect.methodAria', {method: label}),
  actionDisabled: actionLoading.value !== null && actionLoading.value !== key,
})))

async function connectMethod(key: LinkedMethodKey) {
  actionLoading.value = key

  try {
    // Already signed in as a native user here -- mint a one-time token bound to this account
    // first so the redirect's landing page (complete-profile.vue) can prove, server-side, that
    // it's really this account asking to attach the new identity.
    const started = await beginConnectProvider()
    if (!started) {
      throw new Error(t('preferences.linkedAccounts.connect.error'))
    }

    // `allowWhileSignedIn` bypasses Amplify's "already signed in" guard for this redirect.
    if (!findAuthProviderByKey(key)) {
      throw new Error(t('preferences.linkedAccounts.connect.error'))
    }
    await signInWithProvider(key, {allowWhileSignedIn: true})
  } catch (error: any) {
    captureHandledError(error, { context: 'LinkedAccountsSection.connectProvider' })
    actionLoading.value = null
    toast.error(error?.message || t('preferences.linkedAccounts.connect.error'))
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- The card header above is the heading; this is its intro. -->
    <p class="m-0 text-sm text-medium-emphasis">{{ t('preferences.linkedAccounts.hint') }}</p>

    <div
        v-if="loading && !user"
        aria-live="polite"
        class="flex items-center gap-3 text-sm text-medium-emphasis"
    >
      <v-progress-circular color="primary" indeterminate size="20"/>
      <span>{{ t('preferences.linkedAccounts.loading') }}</span>
    </div>

    <ul v-else :aria-label="t('preferences.linkedAccounts.listAriaLabel')" class="m-0 flex list-none flex-col gap-3 p-0">
      <li
          v-for="method in methods"
          :key="method.key"
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border border-line p-4"
      >
        <div class="flex min-w-40 flex-1 items-center gap-3">
          <span class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line">
            <v-icon :icon="method.icon" color="primary" size="22"/>
          </span>
          <div class="min-w-0">
            <div class="text-sm font-medium">{{ method.label }}</div>
            <div class="text-sm text-medium-emphasis">{{ getStatusLabel(method.connected) }}</div>
          </div>
        </div>

        <!-- One fixed slot on the right: a connected method shows a check, an unconnected one its button. -->
        <v-icon
            v-if="method.connected"
            :aria-label="t('preferences.linkedAccounts.statusAriaLabel', {method: method.label, status: getStatusLabel(true)})"
            color="success"
            icon="mdi:check-circle-outline"
            role="img"
            size="22"
        />
        <v-btn
            v-else-if="method.showAction"
            :aria-label="method.actionAriaLabel"
            :disabled="method.actionDisabled"
            :loading="actionLoading === method.key"
            prepend-icon="mdi:link-variant"
            @click="connectMethod(method.key)"
        >
          {{ method.actionLabel }}
        </v-btn>
      </li>
    </ul>
  </div>
</template>
