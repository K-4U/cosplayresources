<script lang="ts" setup>
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useProfileCache} from '@/composables/useProfileCache'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'

const props = defineProps<{
  item: Schema['NewsItem']['type']
}>()

const {profile} = useProfileCache(() => props.item.owner ?? null)
const authorName = computed(() => profile.value?.nickname || profile.value?.username || '…')
</script>

<template>
  <div class="flex min-w-0 items-center gap-2">
    <UserAvatar :user-id="item.owner ?? undefined" size="24"/>
    <span class="truncate text-sm font-medium">{{ authorName }}</span>
  </div>
</template>
