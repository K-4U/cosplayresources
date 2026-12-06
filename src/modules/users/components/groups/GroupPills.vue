<script lang="ts" setup>
// @level L3-Humble
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {groupDefinitions} from '@amplify/modules/users/auth/groups'
import {useGroupCache} from '@/composables/useGroupCache'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const {getPillGroups} = useGroupCache()
const groups = computed(() => getPillGroups(props.profile.userId))
</script>

<template>
  <div v-if="groups.length" class="flex flex-wrap gap-1">
    <v-chip
        v-for="group in groups"
        :key="group"
        :prepend-icon="groupDefinitions[group].pill?.icon"
        size="small"
    >
      {{ $t(`groups.${group}`) }}
    </v-chip>
  </div>
</template>
