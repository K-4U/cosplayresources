<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import TotpEnrolDialog from '@/modules/users/components/security/TotpEnrolDialog.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useTotp} from '@/modules/users/composables/useTotp'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {CONTACT_EMAIL} from '@/config/legal'

const {t} = useI18n()
const toast = useToastStore()
const {hasPassword, isAdmin, isModerator} = useAuth()
const {status, loading, refresh, disable} = useTotp()

const enrolling = ref(false)
const confirmingOff = ref(false)
const isStaff = computed(() => isAdmin.value || isModerator.value)

async function turnOff() {
  try {
    const {revokedGroups} = await disable()
    toast.success(revokedGroups.length > 0
        ? t('preferences.security.totp.offStaff')
        : t('preferences.security.totp.off'))
  } catch (err) {
    captureHandledError(err, {context: 'TwoStepVerificationSection.disable'})
    toast.error(t('preferences.security.totp.offFailed'))
  } finally {
    confirmingOff.value = false
  }
}

function enrolled() {
  toast.success(t('preferences.security.totp.on'))
}

onMounted(refresh)
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="m-0 text-sm text-medium-emphasis">{{ t('preferences.security.totp.intro') }}</p>

    <!-- An account with no password has no password login to protect: Google or Discord already hold the second factor. -->
    <v-alert v-if="!hasPassword" icon="mdi:shield-check-outline" type="info" variant="tonal">
      {{ t('preferences.security.totp.providerOnly') }}
    </v-alert>

    <template v-else>
      <!-- Off is the state worth noticing: warning tint and a plain consequence, never the error colour. -->
      <div
          :class="status === 'off' ? 'border-warning/50 bg-warning/10' : 'border-line'"
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
      >
        <div class="flex items-center gap-3">
          <v-icon :icon="status === 'on' ? 'mdi:shield-check' : 'mdi:shield-off-outline'" :color="status === 'on' ? 'success' : 'primary'" size="22"/>
          <div aria-live="polite">
            <div :class="status === 'off' ? 'font-bold' : 'font-medium'" class="text-sm">
              {{ status === 'loading' ? t('preferences.security.totp.checking') : status === 'on' ? t('preferences.security.totp.statusOn') : t('preferences.security.totp.statusOff') }}
            </div>
            <div v-if="status === 'off'" class="text-sm text-medium-emphasis">{{ t('preferences.security.totp.statusOffHint') }}</div>
          </div>
        </div>

        <v-btn
            v-if="status === 'off'"
            prepend-icon="mdi:shield-plus-outline"
            @click="enrolling = true"
        >
          {{ t('preferences.security.totp.turnOnButton') }}
        </v-btn>
        <template v-else-if="status === 'on'">
          <ConfirmDialog
              v-model="confirmingOff"
              :confirm-label="t('preferences.security.totp.offConfirm')"
              :loading="loading"
              :message="isStaff ? t('preferences.security.totp.offMessageStaff') : t('preferences.security.totp.offMessage')"
              color="error"
              confirm-icon="mdi:shield-off-outline"
              @confirm="turnOff"
          >
            <template #activator="{props: activatorProps}">
              <v-btn v-bind="activatorProps" prepend-icon="mdi:shield-off-outline">
                {{ t('preferences.security.totp.turnOffButton') }}
              </v-btn>
            </template>
          </ConfirmDialog>
        </template>
      </div>

      <p v-if="isStaff" class="m-0 text-sm text-medium-emphasis">{{ t('preferences.security.totp.staffNote') }}</p>
      <!-- Only useful once there is a device to lose. -->
      <p v-if="status === 'on'" class="m-0 text-sm text-medium-emphasis">
        {{ t('preferences.security.totp.lostDevice') }}
        <a :href="`mailto:${CONTACT_EMAIL}`" class="text-primary font-bold">{{ CONTACT_EMAIL }}</a>
        {{ t('preferences.security.totp.lostDeviceAfter') }}
      </p>
    </template>

    <TotpEnrolDialog v-model="enrolling" @done="enrolled"/>
  </div>
</template>
