<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useGroupCache} from '@/composables/useGroupCache'
import RelativeDate from '@/components/ui/RelativeDate.vue'
import WashiTape from '@/components/ui/WashiTape.vue'
import {useAuth} from '@/modules/users/composables/useAuth'
import ProfileAvatarViewer from '@/modules/users/components/profile/ProfileAvatarViewer.vue'
import ProfileSocialLinks from '@/modules/users/components/ProfileSocialLinks.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {user} = useAuth()
const {getRole} = useGroupCache()

const isOwner = computed(() => !!user.value && user.value.userId === props.profile.userId)
const username = computed(() => props.profile.username ?? '')
const role = computed(() => getRole(props.profile.userId))

const rowClass = 'flex items-baseline justify-between gap-4 border-b border-dotted border-line py-1.5 last:border-0'
</script>

<template>
  <!-- Tape sits outside the card: v-card clips its overflow, so tape inside it would be cut off. -->
  <div class="relative">
    <WashiTape :seed="profile.userId"/>
    <!-- On tablets the avatar sits left of the facts, which keeps the card short. -->
    <v-card class="grid grid-cols-1 p-6 sm:max-lg:grid-cols-[auto_1fr] sm:max-lg:gap-x-6">
      <div class="flex flex-col items-center self-center text-center">
        <ProfileAvatarViewer :profile="profile"/>
        <h1 class="m-0 mt-4 text-2xl leading-tight font-bold break-words">{{ profile.nickname || username }}</h1>
        <v-chip v-if="role" :color="role === 'admin' ? 'primary' : 'secondary'" :prepend-icon="role === 'admin' ? 'mdi:crown' : 'mdi:shield'" class="mt-2" size="small" variant="flat">
          {{ $t(`publicProfile.role.${role}`) }}
        </v-chip>
      </div>

      <div class="min-w-0 sm:max-lg:border-l-2 sm:max-lg:border-dashed sm:max-lg:border-line sm:max-lg:pl-6">
        <dl class="m-0 mt-5 flex flex-col border-t-2 border-dashed border-line pt-3 text-sm sm:max-lg:mt-0 sm:max-lg:border-t-0 sm:max-lg:pt-0">
          <div v-if="username" :class="rowClass">
            <dt class="text-medium-emphasis">{{ $t('profile.fieldUsername') }}</dt>
            <dd class="m-0 font-medium">@{{ username }}</dd>
          </div>
          <div v-if="profile.pronouns" :class="rowClass">
            <dt class="text-medium-emphasis">{{ $t('profile.fieldPronouns') }}</dt>
            <dd class="m-0 font-medium">{{ profile.pronouns }}</dd>
          </div>
          <div v-if="profile.createdAt" :class="rowClass">
            <dt class="text-medium-emphasis">{{ $t('publicProfile.memberSince') }}</dt>
            <dd class="m-0 font-medium"><RelativeDate :date="profile.createdAt"/></dd>
          </div>
        </dl>

        <ProfileSocialLinks :profile="profile"/>

        <v-btn v-if="isOwner" :to="`/profile/@${username}/edit`" block class="mt-4" prepend-icon="mdi:pencil">
          {{ $t('publicProfile.editProfile') }}
        </v-btn>
      </div>
    </v-card>
  </div>
</template>
