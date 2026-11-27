<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import {useContributorStats} from '@/modules/users/composables/useContributorStats'

const props = defineProps<{
  /** The person who added the store (or tip). */
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()
const {sharedCount} = useContributorStats(() => props.profile.userId)

const username = computed(() => props.profile.username ?? '')
const displayName = computed(() => props.profile.nickname || username.value)
</script>

<template>
  <v-card class="flex flex-col gap-4 p-6">
    <div class="flex items-center gap-3.5">
      <UserAvatar :user-id="profile.userId" class="shrink-0" size="48"/>
      <div class="min-w-0 flex-1">
        <h2 class="m-0 truncate text-sm font-heading font-bold">{{ t('contributor.contributedBy', {name: displayName}) }}</h2>
        <p v-if="profile.pronouns || sharedCount" class="m-0 mt-0.5 text-[11px] text-medium-emphasis">
          <template v-if="profile.pronouns">{{ profile.pronouns }}</template>
          <template v-if="profile.pronouns && sharedCount"> • </template>
          <template v-if="sharedCount">{{ t('contributor.sharedCount', {count: sharedCount}) }}</template>
        </p>
      </div>
    </div>

    <MarkdownRenderer v-if="profile.bio" :content="profile.bio" class="line-clamp-4 text-xs leading-relaxed text-medium-emphasis" compact/>

    <div v-if="username" class="border-t border-line pt-2.5 text-xs">
      <router-link :to="`/profile/@${username}`" class="flex items-center gap-1 font-medium text-primary no-underline hover:underline">
        {{ t('contributor.viewAll', {name: displayName}) }}
        <v-icon size="14">mdi:arrow-right</v-icon>
      </router-link>
    </div>
  </v-card>
</template>
