<script setup lang="ts">
import {computed} from 'vue'
import {VCard} from 'vuetify/components'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import GroupPills from '@/modules/users/components/groups/GroupPills.vue'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import {useContributorStats} from '@/modules/users/composables/useContributorStats'

const props = defineProps<{
  /** The person who added the store (or tip). */
  profile: Schema['Profile']['type']
  /** For a card that sits below a deeper heading than the page's own. */
  headingTag?: 'h2' | 'h4'
  /** Without a card of its own, for use inside the card of the item it belongs to. */
  embedded?: boolean
}>()

const {t} = useI18n()
const {sharedCount} = useContributorStats(() => props.profile.userId)

const username = computed(() => props.profile.username ?? '')
const displayName = computed(() => props.profile.nickname || username.value)
</script>

<template>
  <component :is="embedded ? 'div' : VCard" :class="embedded ? '' : 'p-6'" class="flex flex-col gap-4">
    <div class="flex items-center gap-3.5">
      <UserAvatar :user-id="profile.userId" class="shrink-0" size="48"/>
      <div class="min-w-0 flex-1">
        <component :is="headingTag ?? 'h2'" class="m-0 text-sm font-heading font-bold" :class="embedded ? 'break-words' : 'truncate'">{{ t('contributor.contributedBy', {name: displayName}) }}</component>
        <p v-if="profile.pronouns || sharedCount" class="m-0 mt-0.5 text-[11px] text-medium-emphasis">
          <template v-if="profile.pronouns">{{ profile.pronouns }}</template>
          <template v-if="profile.pronouns && sharedCount"> • </template>
          <template v-if="sharedCount">{{ t('contributor.sharedCount', {count: sharedCount}) }}</template>
        </p>
        <GroupPills :profile="profile" class="mt-1.5"/>
      </div>
    </div>

    <div v-if="username" class="border-t border-line pt-2.5 text-xs">
      <router-link :to="`/profile/@${username}`" class="flex items-center gap-1 font-medium text-primary no-underline hover:underline">
        {{ t('contributor.view.all', {name: displayName}) }}
        <v-icon size="14">mdi:arrow-right</v-icon>
      </router-link>
    </div>
  </component>
</template>
