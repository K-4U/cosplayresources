<script setup lang="ts">
// @level L3-Humble
import {computed, ref} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import GroupPills from '@/modules/users/components/groups/GroupPills.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()
const open = ref(false)

const displayName = computed(() => props.profile.nickname || props.profile.username || '')
const profilePath = computed(() => `/profile/@${props.profile.username}`)

// Without hover (touch) the first tap opens the card, the second tap follows the link.
function onTap(event: MouseEvent) {
  if (open.value || !window.matchMedia('(hover: none)').matches) return
  event.preventDefault()
  open.value = true
}
</script>

<template>
  <v-menu v-model="open" :open-on-click="false" open-on-focus open-on-hover :open-delay="200" :close-delay="150" location="bottom start">
    <template #activator="{ props: menuProps }">
      <span v-bind="menuProps" @click.capture="onTap">
        <router-link :to="profilePath" class="font-semibold text-sm text-primary no-underline">{{ displayName }}</router-link>
      </span>
    </template>
    <v-card class="flex w-72 flex-col gap-3 p-4">
      <div class="flex items-center gap-3">
        <UserAvatar :user-id="profile.userId" class="shrink-0" size="48"/>
        <div class="min-w-0 flex-1">
          <p class="m-0 truncate text-sm font-heading font-bold">{{ displayName }}</p>
          <p class="m-0 truncate text-xs text-medium-emphasis">
            @{{ profile.username }}<template v-if="profile.pronouns"> • {{ profile.pronouns }}</template>
          </p>
        </div>
      </div>
      <GroupPills :profile="profile"/>
      <p v-if="profile.bio" class="m-0 line-clamp-3 text-xs text-medium-emphasis">{{ profile.bio }}</p>
      <router-link :to="profilePath" class="flex items-center gap-1 text-xs font-medium text-primary no-underline hover:underline">
        {{ t('contributor.view.profile') }}
        <v-icon size="14">mdi:arrow-right</v-icon>
      </router-link>
    </v-card>
  </v-menu>
</template>
