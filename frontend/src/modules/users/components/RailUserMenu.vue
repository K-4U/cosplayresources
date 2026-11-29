<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAuth} from '../composables/useAuth'
import UserAvatar from './UserAvatar.vue'
import UserMenuItems from './UserMenuItems.vue'

// Inline accordion variant of the user menu, used only when the desktop
// rail is expanded: the menu expands within the rail's own space instead
// of popping over the page as a floating v-menu (per explicit user choice).
const {t} = useI18n()
const {user, profile} = useAuth()
const expanded = ref(false)

const displayName = computed(() => profile.value?.nickname || profile.value?.username || '')

function toggle() {
  expanded.value = !expanded.value
}
</script>

<template>
  <div class="flex flex-col">
    <v-expand-transition>
      <div v-if="expanded" class="border-b border-line-strong">
        <UserMenuItems/>
      </div>
    </v-expand-transition>

    <button
        :aria-expanded="expanded"
        :aria-label="t('userMenu.ariaLabel')"
        class="flex items-center gap-3 w-full px-4 py-2 bg-transparent border-none cursor-pointer rounded-xl text-start hover:bg-on-surface/6"
        type="button"
        @click="toggle"
    >
      <UserAvatar :user-id="user?.userId" size="36"/>
      <span class="flex-auto min-w-0 text-xs font-bold truncate">{{ displayName }}</span>
      <v-icon
          :icon="expanded ? 'mdi:chevron-down' : 'mdi:chevron-up'"
          class="shrink-0 opacity-70"
          size="20"
      />
    </button>
  </div>
</template>
