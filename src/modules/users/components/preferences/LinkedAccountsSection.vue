<!-- @level L2-Controller -->
<script lang="ts" setup>
import {computed, ref, useId} from 'vue'
import {useI18n} from 'vue-i18n'
import SectionCard from '@/components/layout/SectionCard.vue'
import {useAccountLinking} from '@/modules/users/composables/useAccountLinking'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'

type LinkedMethodKey = 'password' | 'google' | 'facebook'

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
const toast = useToastStore()
const {user, loading, signInWithGoogle, signInWithFacebook} = useAuth()
const {beginConnectProvider} = useAccountLinking()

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

function getStatusLabel(connected: boolean) {
  return connected
      ? t('preferences.linkedAccounts.connected')
      : t('preferences.linkedAccounts.notConnected')
}

// Password sign-in has no "connect" action of its own here (it's set up during signup / the
// complete-profile wizard) -- this row only ever shows a "coming soon" management tooltip.
function getTooltip(key: LinkedMethodKey) {
  return key === 'password' ? t('preferences.linkedAccounts.passwordManageComingSoon') : ''
}

const methods = computed<LinkedMethodRow[]>(() => ([
  {key: 'password' as const, icon: 'mdi:lock-outline', connected: hasPassword.value},
  {key: 'google' as const, icon: 'mdi:google', connected: hasGoogle.value},
  {key: 'facebook' as const, icon: 'mdi:facebook', connected: hasFacebook.value},
]).map(({key, icon, connected}) => ({
  key,
  label: t(`preferences.linkedAccounts.methods.${key}`),
  icon,
  connected,
  // There's no working "disconnect" flow, so once a method is connected we just show its status
  // -- only unconnected social providers get a (functional) Connect button. Password never gets
  // an action here.
  showAction: key !== 'password' && !connected,
  actionLabel: t('preferences.linkedAccounts.connect'),
  actionAriaLabel: t('preferences.linkedAccounts.connectMethodAria', {method: t(`preferences.linkedAccounts.methods.${key}`)}),
  actionDisabled: actionLoading.value !== null && actionLoading.value !== key,
  tooltip: getTooltip(key),
})))

async function connectMethod(key: LinkedMethodKey) {
  if (key === 'password') {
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
    if (key === 'google') {
      await signInWithGoogle({allowWhileSignedIn: true})
      return
    }

    if (key === 'facebook') {
      await signInWithFacebook({allowWhileSignedIn: true})
      return
    }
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

<style scoped>
.linked-account-row {
  border: 1px solid color-mix(in srgb, var(--color-border-strong) 45%, transparent);
}

.min-w-0 {
  min-width: 0;
}
</style>
