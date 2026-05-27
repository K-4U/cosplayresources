<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import UserAvatar from '../../auth/components/UserAvatar.vue'

defineProps<{
  profile: Schema['Profile']['type']
  profilePicUrl: string
  displayName: string
  usernameLabel: string
  isOwner: boolean
  routeUsername: string
}>()
</script>

<template>
  <v-card class="glass-card h-100" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex flex-column align-center text-center">
        <UserAvatar :src="profilePicUrl || null" :name="displayName" size="96"/>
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
      </div>
    </v-card-text>
  </v-card>
</template>
