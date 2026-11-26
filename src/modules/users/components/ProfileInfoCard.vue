<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useAuth} from '@/modules/users/composables/useAuth'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import ProfileSocialLinks from './ProfileSocialLinks.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
  showEditButton?: boolean
}>()

const {user} = useAuth()

const isOwner = computed(() => !!user.value && user.value.userId === props.profile.userId)
const username = computed(() => props.profile.username ?? '')
const displayName = computed(() => props.profile.nickname || username.value)
const usernameLabel = computed(() => username.value ? `@${username.value}` : '')
</script>

<template>
  <v-card class="h-full">
    <v-card-text class="p-6">
      <div class="flex flex-col items-center text-center">
        <UserAvatar :user-id="profile.userId" size="96"/>
        <div class="flex items-baseline justify-center flex-wrap gap-2 mt-4">
          <component :is="username ? 'router-link' : 'h1'" :to="username ? `/profile/@${username}` : undefined"
                     class="text-xs font-bold no-underline text-on-surface">
            {{ displayName }}
          </component>
          <span v-if="profile.pronouns" class="text-medium-emphasis text-xs">({{ profile.pronouns }})</span>
        </div>
        <div v-if="username" class="text-medium-emphasis text-xs mt-1">{{ usernameLabel }}</div>
        <v-btn
            v-if="isOwner && showEditButton !== false"
            :to="`/profile/@${username}/edit`"
            class="mt-4"
            color="primary"
            prepend-icon="mdi:pencil"
            variant="tonal"
        >
          {{ $t('publicProfile.editProfile') }}
        </v-btn>
        <ProfileSocialLinks :profile="profile" class="mt-4"/>
      </div>
    </v-card-text>
  </v-card>
</template>
