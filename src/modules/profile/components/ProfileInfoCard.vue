<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '../../../../amplify/data/resource'
import {useAuth} from '../../auth/composables/useAuth'
import UserAvatar from '../../auth/components/UserAvatar.vue'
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
  <v-card class="glass-card h-100" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex flex-column align-center text-center">
        <UserAvatar :user-id="profile.userId" size="96"/>
        <div class="d-flex align-baseline justify-center flex-wrap gap-2 mt-4">
          <component :is="username ? 'router-link' : 'h1'" :to="username ? `/profile/@${username}` : undefined"
                     class="text-h4 font-weight-bold text-decoration-none text-on-surface">
            {{ displayName }}
          </component>
          <span v-if="profile.pronouns" class="text-medium-emphasis text-body-1">({{ profile.pronouns }})</span>
        </div>
        <div v-if="username" class="text-medium-emphasis text-caption mt-1">{{ usernameLabel }}</div>
        <v-btn
            v-if="isOwner && showEditButton !== false"
            :to="`/profile/@${username}/edit`"
            class="mt-4"
            color="primary"
            prepend-icon="mdi:pencil"
            rounded="xl"
            variant="tonal"
        >
          {{ $t('publicProfile.editProfile') }}
        </v-btn>
        <ProfileSocialLinks :profile="profile" class="mt-4"/>
      </div>
    </v-card-text>
  </v-card>
</template>
