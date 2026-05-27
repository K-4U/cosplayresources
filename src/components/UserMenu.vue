<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {AuthUser} from '../modules/auth/composables/useAuth'

const props = defineProps<{
  user: AuthUser
  nickname: string | null | undefined
  profileUsername: string | null | undefined
  avatarUrl: string
  isDark: boolean
}>()

const emit = defineEmits<{
  toggleDarkMode: []
  signOut: []
}>()

const {t} = useI18n()
const menuOpen = ref(false)

const userInitials = computed(() => {
  const name = props.nickname || props.profileUsername || props.user?.username || ''
  return name.replace(/^@/, '').slice(0, 2).toUpperCase()
})

const profileLink = computed(() =>
    props.profileUsername ? `/profile/@${props.profileUsername}` : '/profile'
)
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
          aria-label="User menu"
          class="mr-2"
          icon
          v-bind="menuProps"
          variant="text"
      >
        <v-avatar color="primary" size="36">
          <v-img v-if="avatarUrl" :src="avatarUrl" cover/>
          <span v-else class="text-caption font-weight-bold text-white">{{ userInitials }}</span>
        </v-avatar>
      </v-btn>
    </template>

    <v-card class="glass-card user-menu" elevation="0" min-width="240">
      <div class="px-4 pt-4 pb-3 d-flex align-center ga-3">
        <v-avatar color="primary" size="48">
          <v-img v-if="avatarUrl" :src="avatarUrl" cover/>
          <span v-else class="text-body-2 font-weight-bold text-white">{{ userInitials }}</span>
        </v-avatar>
        <div class="overflow-hidden">
          <div class="font-weight-bold text-body-2 text-truncate">{{ nickname || profileUsername || user.username }}</div>
          <div class="text-caption text-medium-emphasis text-truncate">@{{ profileUsername || user.username }}</div>
        </div>
      </div>
      <v-divider></v-divider>

      <v-list class="bg-transparent py-2" density="compact">
        <v-list-item
            :title="t('userMenu.yourProfile')"
            :to="profileLink"
            class="mx-2 mb-1"
            color="primary"
            prepend-icon="mdi-account-circle"
            rounded="lg"
        ></v-list-item>
        <v-list-item
            :title="t('userMenu.settings')"
            class="mx-2 mb-1"
            color="primary"
            prepend-icon="mdi-cog"
            rounded="lg"
            to="/settings"
        ></v-list-item>

        <v-list-item
            :title="t('userMenu.darkMode')"
            class="mx-2 mb-1"
            prepend-icon="mdi-theme-light-dark"
            rounded="lg"
            @click.stop="emit('toggleDarkMode')"
        >
          <template #append>
            <v-switch
                :model-value="isDark"
                color="primary"
                density="compact"
                hide-details
                @click.stop="emit('toggleDarkMode')"
            ></v-switch>
          </template>
        </v-list-item>
      </v-list>

      <v-divider></v-divider>
      <div class="pa-2">
        <v-btn
            block
            class="text-none font-weight-bold"
            color="error"
            prepend-icon="mdi-logout"
            rounded="lg"
            variant="tonal"
            @click="emit('signOut')"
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
