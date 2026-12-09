<script lang="ts" setup>
// @level L3-Humble
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {groupDefinitions, pillGroupsOf} from '@amplify/modules/users/auth/groups'

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const groups = computed(() => pillGroupsOf(props.profile.publicGroups))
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
