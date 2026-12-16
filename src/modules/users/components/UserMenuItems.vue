<script lang="ts" setup>
import {computed} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAuth} from '../composables/useAuth'

// Shared menu contents (Profile / Settings / Sign out), rendered by `UserMenuPanel` inside the app-bar popover
// (desktop) and the slide-in panel (mobile). Admin is intentionally not included here: it has its own top-level
// entry in the top navigation.
const {t} = useI18n()
const {profile} = useAuth()
const router = useRouter()

const profileLink = computed(() => profile.value?.username ? `/profile/@${profile.value.username}` : '/profile')

function handleSignOut() {
  void router.push({path: '/logout', query: {redirect: router.currentRoute.value.fullPath}})
}
</script>

<template>
  <v-list class="bg-transparent py-2" density="compact">
    <v-list-item
        :title="t('userMenu.yourProfile')"
        tabindex="0"
        :to="profileLink"
        class="mx-2 mb-1"
        color="primary"
        prepend-icon="mdi:account-circle"
        rounded="lg"
    />
    <v-list-item
        :title="t('drafts.my.menu')"
        tabindex="0"
        class="mx-2 mb-1"
        color="primary"
        prepend-icon="mdi:file-document-edit-outline"
        rounded="lg"
        to="/drafts"
    />
    <v-list-item
        :title="t('userMenu.preferences')"
        tabindex="0"
        class="mx-2 mb-1"
        color="primary"
        prepend-icon="mdi:cog"
        rounded="lg"
        to="/preferences"
    />
  </v-list>

  <v-divider/>
  <div class="p-2">
    <v-btn
        block
        color="error"
        prepend-icon="mdi:logout"
        @click="handleSignOut"
    >
      {{ t('common.sign.out') }}
    </v-btn>
  </div>
</template>
