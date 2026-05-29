<script lang="ts" setup>
import {computed} from 'vue'
import {useRoute} from 'vue-router'
import type {Schema} from '../../../../amplify/data/resource'
import {useAuth} from '../../auth/composables/useAuth'
import UserAvatar from '../../auth/components/UserAvatar.vue'
import ProfileSocialLinks from './ProfileSocialLinks.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {user} = useAuth()
const route = useRoute()

const routeUsername = computed(() => {
  const raw = (route.params as { username?: string }).username ?? ''
  return raw.replace(/^@+/, '')
})

const isOwner = computed(() => !!user.value && user.value.userId === props.profile.userId)
const displayName = computed(() => props.profile.nickname || routeUsername.value)
const usernameLabel = computed(() => routeUsername.value ? `@${routeUsername.value}` : '')
</script>

<template>
  <v-card class="glass-card h-100" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex flex-column align-center text-center">
        <UserAvatar :user-id="profile.userId" size="96"/>
        <h1 class="text-h4 font-weight-bold mt-4">{{ displayName }}</h1>
        <div class="text-primary text-subtitle-1 font-weight-medium mt-1">{{ usernameLabel }}</div>
        <div v-if="profile.pronouns" class="text-medium-emphasis text-body-2 mt-2">{{ profile.pronouns }}</div>
        <v-btn
            v-if="isOwner"
            :to="`/profile/@${routeUsername}/edit`"
            class="mt-4"
            color="primary"
            prepend-icon="mdi-pencil"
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
