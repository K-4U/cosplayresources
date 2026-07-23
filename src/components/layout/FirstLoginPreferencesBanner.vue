<script setup lang="ts">
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAuth} from '@/modules/users/composables/useAuth'
import {FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY, useSettingsStore} from '@/stores/settings'

const {t} = useI18n()
const router = useRouter()
const {user} = useAuth()
const settings = useSettingsStore()

const hasPendingFirstLoginBanner = ref(
  typeof window !== 'undefined'
    && sessionStorage.getItem(FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY) === '1',
)
const visible = ref(false)

function consumeFirstLoginBannerTrigger() {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY)
  hasPendingFirstLoginBanner.value = false
}

function markSeen() {
  settings.hasSeenPreferencesHint = true
  visible.value = false
  consumeFirstLoginBannerTrigger()
}

async function goToPreferences() {
  markSeen()
  await router.push('/preferences')
}

watch([() => user.value?.userId, () => settings.hasSeenPreferencesHint], ([userId, hasSeenPreferencesHint]) => {
  if (!userId) {
    visible.value = false
    return
  }

  if (hasSeenPreferencesHint !== false) {
    visible.value = false
    return
  }

  if (hasPendingFirstLoginBanner.value) {
    visible.value = true
    consumeFirstLoginBannerTrigger()
  }
}, {immediate: true})
</script>

<template>
  <v-container v-if="visible" class="pt-6 pb-0" fluid>
    <v-row justify="center">
      <v-col cols="12" style="max-width: 1400px;">
        <section
            :aria-label="t('common.preferencesBanner.ariaLabel')"
            aria-atomic="true"
            aria-live="polite"
        >
          <v-alert
              border="start"
              class="tactile-card first-login-preferences-banner"
              color="info"
              elevation="0"
              icon="mdi:tune-variant"
              rounded="0"
              type="info"
              variant="tonal"
          >
            <div class="d-flex flex-column flex-md-row align-md-center ga-3 w-100">
              <div class="text-body-medium font-weight-medium">
                {{ t('common.preferencesBanner.message') }}
              </div>

              <div class="d-flex align-center flex-wrap ga-2 ms-md-auto">
                <v-btn color="primary" variant="outlined" @click="goToPreferences">
                  {{ t('common.preferencesBanner.action') }}
                </v-btn>
                <v-btn
                    :aria-label="t('common.preferencesBanner.dismiss')"
                    icon="mdi:close"
                    variant="text"
                    @click="markSeen"
                />
              </div>
            </div>
          </v-alert>
        </section>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.first-login-preferences-banner {
  width: 100%;
  background: var(--color-surface-raised);
  border: 1px solid var(--color-border);
}
</style>
