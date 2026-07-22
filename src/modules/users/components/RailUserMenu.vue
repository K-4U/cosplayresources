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
  <div class="rail-user-menu">
    <v-expand-transition>
      <div v-if="expanded" class="rail-user-menu__items">
        <UserMenuItems/>
      </div>
    </v-expand-transition>

    <button
        :aria-expanded="expanded"
        :aria-label="t('userMenu.ariaLabel')"
        class="rail-user-menu__trigger"
        type="button"
        @click="toggle"
    >
      <UserAvatar :user-id="user?.userId" size="36"/>
      <span class="rail-user-menu__name text-body-small font-weight-bold text-truncate">{{ displayName }}</span>
      <v-icon
          :icon="expanded ? 'mdi:chevron-down' : 'mdi:chevron-up'"
          class="rail-user-menu__chevron"
          size="20"
      />
    </button>
  </div>
</template>

<style scoped>
.rail-user-menu {
  display: flex;
  flex-direction: column;
}

.rail-user-menu__items {
  border-bottom: 1px solid var(--color-border-strong);
}

.rail-user-menu__trigger {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 8px 16px;
  background: transparent;
  border: none;
  cursor: pointer;
  border-radius: 12px;
  text-align: start;
}

.rail-user-menu__trigger:hover {
  background: rgb(var(--v-theme-on-surface) / 0.06);
}

.rail-user-menu__name {
  flex: 1 1 auto;
  min-width: 0;
}

.rail-user-menu__chevron {
  flex: 0 0 auto;
  opacity: 0.7;
}
</style>
