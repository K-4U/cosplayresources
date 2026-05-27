<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import UserAvatar from '../../auth/components/UserAvatar.vue'
import ProfileSocialLinks from './ProfileSocialLinks.vue'

defineProps<{
  profile: Schema['Profile']['type']
  profilePicUrl: string
  displayName: string
  usernameLabel: string
  isOwner: boolean
  routeUsername: string
  externalLinks: Array<{ key: string; label: string; icon: string; url: string }>
  textLinks: Array<{ key: string; label: string; icon: string; value: string }>
}>()
</script>

<template>
  <v-card class="glass-card" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex flex-column align-center text-center">
        <UserAvatar :src="profilePicUrl || null" :name="displayName" size="96"/>
        <h1 class="text-h4 font-weight-bold mt-4">{{ displayName }}</h1>
        <div class="text-primary text-subtitle-1 font-weight-medium mt-1">{{ usernameLabel }}</div>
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
      </div>

      <div v-if="profile.pronouns" class="text-medium-emphasis text-body-1 text-center mt-4">
        {{ profile.pronouns }}
      </div>

      <p v-if="profile.bio" class="text-body-1 text-medium-emphasis text-center mt-4 mb-0" style="white-space: pre-wrap;">
        {{ profile.bio }}
      </p>

      <ProfileSocialLinks
          v-if="externalLinks.length || textLinks.length"
          :external-links="externalLinks"
          :text-links="textLinks"
          class="mt-6"
      />
    </v-card-text>
  </v-card>
</template>
