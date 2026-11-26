<!-- @level L2-Controller -->
<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import SectionCard from '@/components/layout/SectionCard.vue'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {findAuthProviderByKey, getEnabledAuthProviders} from '@amplify/shared/auth-providers'
import {captureHandledError} from '@/plugins/sentry'

// 'password' or a provider registry key (see amplify/shared/auth-providers.ts)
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
  tooltip: string
}

const {t} = useI18n()
const router = useRouter()
const toast = useToastStore()
const {user, hasPassword, loading, signInWithProvider} = useAuth()
const {beginConnectProvider} = useAccountLinking()

const idBase = `linked-accounts-${useId().replace(/:/g, '')}`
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

function getTooltip(key: LinkedMethodKey) {
  return ''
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
  showAction: key === 'password' || !connected,
  actionLabel: key === 'password'
      ? t('preferences.linkedAccounts.managePassword')
      : t('preferences.linkedAccounts.connect'),
  actionAriaLabel: key === 'password'
      ? `${t('preferences.linkedAccounts.managePassword')} ${label}`
      : t('preferences.linkedAccounts.connectMethodAria', {method: label}),
  actionDisabled: key === 'password' ? false : actionLoading.value !== null && actionLoading.value !== key,
  tooltip: getTooltip(key),
})))

async function connectMethod(key: LinkedMethodKey) {
  if (key === 'password') {
    await router.push('/preferences/password')
    return
  }

  actionLoading.value = key

  try {
    // Already signed in as a native user here -- mint a one-time token bound to this account
    // first so the redirect's landing page (complete-profile.vue) can prove, server-side, that
    // it's really this account asking to attach the new identity.
    const started = await beginConnectProvider()
    if (!started) {
      throw new Error(t('preferences.linkedAccounts.connectError'))
    }

    // `allowWhileSignedIn` bypasses Amplify's "already signed in" guard for this redirect.
    if (!findAuthProviderByKey(key)) {
      throw new Error(t('preferences.linkedAccounts.connectError'))
    }
    await signInWithProvider(key, {allowWhileSignedIn: true})
  } catch (error: any) {
    captureHandledError(error, { context: 'LinkedAccountsSection.connectProvider' })
    actionLoading.value = null
    toast.error(error?.message || t('preferences.linkedAccounts.connectError'))
  }
}
</script>

<template>
  <SectionCard :title="t('preferences.linkedAccounts.title')" icon="mdi:link-variant">
    <div class="text-sm text-medium-emphasis mb-4">{{ t('preferences.linkedAccounts.hint') }}</div>

    <div
        v-if="loading && !user"
        aria-live="polite"
        class="flex items-center gap-3 text-sm text-medium-emphasis"
    >
      <v-progress-circular color="primary" indeterminate size="20"/>
      <span>{{ t('preferences.linkedAccounts.loading') }}</span>
    </div>

    <ul v-else :aria-label="t('preferences.linkedAccounts.listAriaLabel')" class="flex flex-col gap-3">
      <li
          v-for="method in methods"
          :key="method.key"
          class="border border-line-strong/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl"
      >
        <div class="flex items-center gap-3 min-w-0">
          <v-icon :icon="method.icon" color="primary" size="22"/>
          <div class="min-w-0">
            <div :id="`${idBase}-${method.key}-label`" class="font-medium text-sm">
              {{ method.label }}
            </div>
          </div>
        </div>

        <div class="flex items-center flex-wrap justify-end gap-3">
          <v-chip
              :aria-label="t('preferences.linkedAccounts.statusAriaLabel', {method: method.label, status: getStatusLabel(method.connected)})"
              :color="method.connected ? 'success' : undefined"
              :text="getStatusLabel(method.connected)"
              size="small"
              variant="tonal"
          />

          <v-tooltip v-if="method.tooltip" :text="method.tooltip" location="top">
            <template #activator="{ props: tooltipProps }">
              <v-icon
                  v-bind="tooltipProps"
                  :aria-label="`${method.label}: ${method.tooltip}`"
                  color="medium-emphasis"
                  icon="mdi:information-outline"
                  size="20"
                  tabindex="0"
              />
            </template>
          </v-tooltip>

          <v-btn
              v-else-if="method.showAction"
              :aria-describedby="`${idBase}-${method.key}-label`"
              :aria-label="method.actionAriaLabel"
              :disabled="method.actionDisabled"
              :loading="actionLoading === method.key"
              rounded="pill"
              variant="outlined"
              @click="connectMethod(method.key)"
          >
            {{ method.actionLabel }}
          </v-btn>
        </div>
      </li>
    </ul>
  </SectionCard>
</template>
