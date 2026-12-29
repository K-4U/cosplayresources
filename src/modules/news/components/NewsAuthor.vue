<script lang="ts" setup>
import type {Schema} from '@amplify/data/resource'
import {useProfileCache} from '@/composables/useProfileCache'
import ContributorCard from '@/modules/users/components/ContributorCard.vue'

/** The author's details as a part of the news item's own card; nothing when the account no longer exists. */
const props = defineProps<{
  item: Schema['NewsItem']['type']
  headingTag?: 'h2' | 'h4'
}>()

const {profile, missing} = useProfileCache(() => props.item.owner ?? null)
</script>

<template>
  <aside v-if="item.owner && !missing" class="border-dashed border-line max-md:border-t-2 max-md:pt-5 md:border-l-2 md:pl-6">
    <ContributorCard v-if="profile" :heading-tag="headingTag" :profile="profile" embedded/>
    <v-skeleton-loader v-else type="list-item-avatar-two-line"/>
  </aside>
</template>
