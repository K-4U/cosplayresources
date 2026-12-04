<script lang="ts" setup>
import {computed} from 'vue'
import {useAuth} from '../composables/useAuth'
import UserAvatar from './UserAvatar.vue'
import UserMenuItems from './UserMenuItems.vue'

// What the user menu shows: who is signed in, then the shared menu items. Used by `UserMenu` both in its desktop
// popover and in its phone side panel, so the two never drift apart.
const {user, profile} = useAuth()

const displayName = computed(() => profile.value?.nickname || profile.value?.username || '')
</script>

<template>
  <div class="px-4 pt-4 pb-3 flex items-center gap-3">
    <UserAvatar :user-id="user?.userId" size="48"/>
    <div class="overflow-hidden">
      <div class="font-bold text-sm truncate">{{ displayName }}</div>
      <div v-if="profile?.username" class="text-xs text-medium-emphasis truncate">@{{ profile.username }}</div>
    </div>
  </div>
  <v-divider/>

  <UserMenuItems/>
</template>
