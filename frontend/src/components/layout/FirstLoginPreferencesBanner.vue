<script setup lang="ts">
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useSettings} from '@/composables/useSettings'
import {FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY, USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users/settings'

const {t} = useI18n()
const router = useRouter()
const {user} = useAuth()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)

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
  <v-container v-if="visible" class="pt-6 pb-0">
    <v-row justify="center">
      <v-col cols="12">
        <section
            :aria-label="t('common.preferencesBanner.ariaLabel')"
            aria-atomic="true"
            aria-live="polite"
        >
          <v-alert
              border="start"
              class="relative w-full paper"
              color="info"
              elevation="0"
              icon="mdi:tune-variant"
              rounded="0"
              type="info"
              variant="tonal"
          >
            <div class="flex flex-col md:flex-row md:items-center gap-3 w-full">
              <div class="text-sm font-medium">
                {{ t('common.preferencesBanner.message') }}
              </div>

              <div class="flex items-center flex-wrap gap-2 md:ms-auto">
                <v-btn prepend-icon="mdi:cog-outline" color="primary" @click="goToPreferences">
                  {{ t('common.preferencesBanner.action') }}
                </v-btn>
                <v-btn variant="text"
                    :aria-label="t('common.preferencesBanner.dismiss')"
                    icon="mdi:close"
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
