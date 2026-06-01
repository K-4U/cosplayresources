<script lang="ts" setup>
import {computed, ref} from 'vue'
import {signOut} from 'aws-amplify/auth'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import {hasAnyAdminAccess} from '../../../plugins/ability'
import type {AppAbility} from '../../../plugins/ability'
import {useAuth} from '../composables/useAuth'
import {useSettingsStore} from '../../../stores/settings'
import UserAvatar from './UserAvatar.vue'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const {user, profile} = useAuth()
const settings = useSettingsStore()
const router = useRouter()
const menuOpen = ref(false)

const displayName = computed(() => profile.value?.nickname || profile.value?.username || '')
const profileLink = computed(() => profile.value?.username ? `/profile/@${profile.value.username}` : '/profile')
const canAccessAdmin = computed(() => hasAnyAdminAccess(can))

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
  <v-menu
      v-model="menuOpen"
      :offset="[8, 0]"
      close-on-content-click
      location="bottom end"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
          :aria-label="t('userMenu.ariaLabel')"
          class="mr-2"
          icon
          v-bind="menuProps"
          variant="text"
      >
        <UserAvatar :user-id="user?.userId" size="36"/>
      </v-btn>
    </template>

    <v-card class="glass-card user-menu" elevation="0" min-width="280">
      <div class="px-4 pt-4 pb-3 d-flex align-center ga-3">
        <UserAvatar :user-id="user?.userId" size="48"/>
        <div class="overflow-hidden">
          <div class="font-weight-bold text-body-2 text-truncate">{{ displayName }}</div>
          <div v-if="profile?.username" class="text-caption text-medium-emphasis text-truncate">@{{
              profile.username
            }}
          </div>
        </div>
      </div>
      <v-divider/>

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
            :title="t('userMenu.settings')"
            class="mx-2 mb-1"
            color="primary"
            prepend-icon="mdi:cog"
            rounded="lg"
            to="/settings"
        />
        <v-list-item
            v-if="canAccessAdmin"
            :title="t('userMenu.admin')"
            class="mx-2 mb-1"
            color="warning"
            prepend-icon="mdi:shield-crown"
            rounded="lg"
            to="/admin"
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
    </v-card>
  </v-menu>
</template>

<style scoped>
.user-menu {
  border-radius: 20px !important;
  overflow: hidden;
}
</style>
