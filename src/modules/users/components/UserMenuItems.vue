<script lang="ts" setup>
import {computed} from 'vue'
import {signOut} from 'aws-amplify/auth'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAuth} from '../composables/useAuth'
import {useSettingsStore} from '@/stores/settings'

// Shared menu contents (Profile / Settings / Dark mode / Sign out), used by
// both the popover `UserMenu` (mobile app-bar, top-nav layout) and the
// rail's inline accordion variant, so the two never drift apart. Admin is
// intentionally not included here — it already has its own top-level nav
// entry in the rail/top-nav.
const {t} = useI18n()
const {profile} = useAuth()
const settings = useSettingsStore()
const router = useRouter()

const profileLink = computed(() => profile.value?.username ? `/profile/@${profile.value.username}` : '/profile')

async function handleSignOut() {
  try {
    await signOut()
    settings.clearCloudUser()
    router.push('/login')
  } catch (err) {
    console.error('Sign out error:', err)
  }
}
</script>

<template>
  <v-list class="bg-transparent py-2" density="compact">
    <v-list-item
        :title="t('userMenu.yourProfile')"
        :to="profileLink"
        class="mx-2 mb-1"
        color="primary"
        prepend-icon="mdi:account-circle"
        rounded="lg"
    />
    <v-list-item
        :title="t('userMenu.preferences')"
        class="mx-2 mb-1"
        color="primary"
        prepend-icon="mdi:cog"
        rounded="lg"
        to="/preferences"
    />
    <v-list-item
        :title="t('userMenu.darkMode')"
        class="mx-2 mb-1"
        prepend-icon="mdi:theme-light-dark"
        rounded="lg"
        @click.stop="settings.toggleTheme()"
    >
      <template #append>
        <v-switch
            :model-value="settings.isDark"
            color="primary"
            density="compact"
            hide-details
            @click.stop="settings.toggleTheme()"
        />
      </template>
    </v-list-item>
  </v-list>

  <v-divider/>
  <div class="pa-2">
    <v-btn
        block
        color="error"
        prepend-icon="mdi:logout"
        variant="tonal"
        @click="handleSignOut"
    >
      {{ t('common.signOut') }}
    </v-btn>
  </div>
</template>
