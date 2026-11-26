<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAuth} from '../composables/useAuth'
import UserAvatar from './UserAvatar.vue'
import UserMenuItems from './UserMenuItems.vue'

const {t} = useI18n()
const {user, profile} = useAuth()
const menuOpen = ref(false)

const displayName = computed(() => profile.value?.nickname || profile.value?.username || '')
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

    <v-card class="rounded-[20px]! overflow-hidden" min-width="280">
      <div class="px-4 pt-4 pb-3 flex items-center gap-3">
        <UserAvatar :user-id="user?.userId" size="48"/>
        <div class="overflow-hidden">
          <div class="font-bold text-sm truncate">{{ displayName }}</div>
          <div v-if="profile?.username" class="text-xs text-medium-emphasis truncate">@{{
              profile.username
            }}
          </div>
        </div>
      </div>
      <v-divider/>

      <UserMenuItems/>
    </v-card>
  </v-menu>
</template>
