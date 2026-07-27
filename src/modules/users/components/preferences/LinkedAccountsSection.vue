<!-- @level L2-Controller -->
<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import SectionCard from '@/components/layout/SectionCard.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'

type LinkedMethodKey = 'password' | 'google' | 'facebook' | 'outlook'

interface LinkedMethodRow {
  key: LinkedMethodKey
  label: string
  icon: string
  connected: boolean
  actionLabel: string
  actionAriaLabel: string
  actionDisabled: boolean
  tooltip: string
}

const {t} = useI18n()
const toast = useToastStore()
const {user, loading, signInWithGoogle, signInWithFacebook, signInWithOutlook} = useAuth()

const idBase = `linked-accounts-${useId().replace(/:/g, '')}`
const actionLoading = ref<LinkedMethodKey | null>(null)

const linkedProviderNames = computed(() => new Set(
    (user.value?.identities ?? [])
        .flatMap(identity => [identity.providerName, identity.providerType])
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .map(value => value.toLowerCase()),
))

const hasPassword = computed(() => Boolean(user.value?.passwordSetAt))
const hasGoogle = computed(() => linkedProviderNames.value.has('google'))
const hasFacebook = computed(() => linkedProviderNames.value.has('facebook'))
const hasOutlook = computed(() => linkedProviderNames.value.has('microsoftentraid') || linkedProviderNames.value.has('outlook'))
const connectedCount = computed(() => [hasPassword.value, hasGoogle.value, hasFacebook.value, hasOutlook.value].filter(Boolean).length)

function getStatusLabel(connected: boolean) {
  return connected
      ? t('preferences.linkedAccounts.connected')
      : t('preferences.linkedAccounts.notConnected')
}

function getTooltip(key: LinkedMethodKey, connected: boolean) {
  if (connected && connectedCount.value <= 1) {
    return t('preferences.linkedAccounts.keepOneMethod')
  }

  if (key === 'password') {
    return t('preferences.linkedAccounts.passwordManageComingSoon')
  }

  if (connected) {
    return t('preferences.linkedAccounts.disconnectComingSoon')
  }

  return ''
}

function isActionDisabled(key: LinkedMethodKey, connected: boolean) {
  if (actionLoading.value !== null && actionLoading.value !== key) {
    return true
  }

  if (connected) {
    return true
  }

  return key === 'password'
}

const methods = computed<LinkedMethodRow[]>(() => [
  {
    key: 'password',
    label: t('preferences.linkedAccounts.methods.password'),
    icon: 'mdi:lock-outline',
    connected: hasPassword.value,
    actionLabel: hasPassword.value ? t('preferences.linkedAccounts.disconnect') : t('preferences.linkedAccounts.connect'),
    actionAriaLabel: t(
        hasPassword.value
            ? 'preferences.linkedAccounts.disconnectMethodAria'
            : 'preferences.linkedAccounts.connectMethodAria',
        {method: t('preferences.linkedAccounts.methods.password')},
    ),
    actionDisabled: isActionDisabled('password', hasPassword.value),
    tooltip: getTooltip('password', hasPassword.value),
  },
  {
    key: 'google',
    label: t('preferences.linkedAccounts.methods.google'),
    icon: 'mdi:google',
    connected: hasGoogle.value,
    actionLabel: hasGoogle.value ? t('preferences.linkedAccounts.disconnect') : t('preferences.linkedAccounts.connect'),
    actionAriaLabel: t(
        hasGoogle.value
            ? 'preferences.linkedAccounts.disconnectMethodAria'
            : 'preferences.linkedAccounts.connectMethodAria',
        {method: t('preferences.linkedAccounts.methods.google')},
    ),
    actionDisabled: isActionDisabled('google', hasGoogle.value),
    tooltip: getTooltip('google', hasGoogle.value),
  },
  {
    key: 'facebook',
    label: t('preferences.linkedAccounts.methods.facebook'),
    icon: 'mdi:facebook',
    connected: hasFacebook.value,
    actionLabel: hasFacebook.value ? t('preferences.linkedAccounts.disconnect') : t('preferences.linkedAccounts.connect'),
    actionAriaLabel: t(
        hasFacebook.value
            ? 'preferences.linkedAccounts.disconnectMethodAria'
            : 'preferences.linkedAccounts.connectMethodAria',
        {method: t('preferences.linkedAccounts.methods.facebook')},
    ),
    actionDisabled: isActionDisabled('facebook', hasFacebook.value),
    tooltip: getTooltip('facebook', hasFacebook.value),
  },
  {
    key: 'outlook',
    label: t('preferences.linkedAccounts.methods.outlook'),
    icon: 'mdi:microsoft-outlook',
    connected: hasOutlook.value,
    actionLabel: hasOutlook.value ? t('preferences.linkedAccounts.disconnect') : t('preferences.linkedAccounts.connect'),
    actionAriaLabel: t(
        hasOutlook.value
            ? 'preferences.linkedAccounts.disconnectMethodAria'
            : 'preferences.linkedAccounts.connectMethodAria',
        {method: t('preferences.linkedAccounts.methods.outlook')},
    ),
    actionDisabled: isActionDisabled('outlook', hasOutlook.value),
    tooltip: getTooltip('outlook', hasOutlook.value),
  },
])

async function connectMethod(key: LinkedMethodKey) {
  if (key === 'password') {
    return
  }

  actionLoading.value = key

  try {
    // While already signed in, Cognito's hosted UI redirect is relied on to attach the matching federated identity.
    if (key === 'google') {
      await signInWithGoogle()
      return
    }

    if (key === 'facebook') {
      await signInWithFacebook()
      return
    }

    await signInWithOutlook()
  } catch (error: any) {
    actionLoading.value = null
    toast.error(error?.message || t('preferences.linkedAccounts.connectError'))
  }
}
</script>

<template>
  <SectionCard :title="t('preferences.linkedAccounts.title')" icon="mdi:link-variant">
    <div class="text-title-small text-medium-emphasis mb-4">{{ t('preferences.linkedAccounts.hint') }}</div>

    <div
        v-if="loading && !user"
        aria-live="polite"
        class="d-flex align-center ga-3 text-body-medium text-medium-emphasis"
    >
      <v-progress-circular color="primary" indeterminate size="20"/>
      <span>{{ t('preferences.linkedAccounts.loading') }}</span>
    </div>

    <ul v-else :aria-label="t('preferences.linkedAccounts.listAriaLabel')" class="d-flex flex-column ga-3">
      <li
          v-for="method in methods"
          :key="method.key"
          class="linked-account-row d-flex flex-column flex-sm-row align-sm-center justify-space-between ga-4 pa-4 rounded-xl"
      >
        <div class="d-flex align-center ga-3 min-w-0">
          <v-icon :icon="method.icon" color="primary" size="22"/>
          <div class="min-w-0">
            <div :id="`${idBase}-${method.key}-label`" class="font-weight-medium text-body-medium">
              {{ method.label }}
            </div>
          </div>
        </div>

        <div class="d-flex align-center flex-wrap justify-end ga-3">
          <v-chip
              :aria-label="t('preferences.linkedAccounts.statusAriaLabel', {method: method.label, status: getStatusLabel(method.connected)})"
              :color="method.connected ? 'success' : undefined"
              :text="getStatusLabel(method.connected)"
              size="small"
              variant="tonal"
          />

          <v-tooltip v-if="method.tooltip" :text="method.tooltip" location="top">
            <template #activator="{ props: tooltipProps }">
              <span
                  v-bind="tooltipProps"
                  :aria-label="`${method.actionAriaLabel}. ${method.tooltip}`"
                  class="d-inline-flex"
              >
                <v-btn
                    :aria-describedby="`${idBase}-${method.key}-label`"
                    :disabled="method.actionDisabled"
                    :loading="actionLoading === method.key"
                    rounded="pill"
                    variant="outlined"
                >
                  {{ method.actionLabel }}
                </v-btn>
              </span>
            </template>
          </v-tooltip>

          <v-btn
              v-else
              :aria-describedby="`${idBase}-${method.key}-label`"
              :aria-label="method.actionAriaLabel"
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

<style scoped>
.linked-account-row {
  border: 1px solid color-mix(in srgb, var(--color-border-strong) 45%, transparent);
}

.min-w-0 {
  min-width: 0;
}
</style>
