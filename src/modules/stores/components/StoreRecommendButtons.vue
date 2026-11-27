<script setup lang="ts">
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'

type Vote = Schema['Vote']['type']

const props = defineProps<{
  /** Every vote on this store (+1 = recommended, -1 = not recommended). */
  votes: Vote[]
  /** The signed-in user's own vote, if any. */
  myVote: Vote | null
}>()

defineEmits<{
  vote: [value: 1 | -1]
}>()

const {t} = useI18n()

const recommendedCount = computed(() => props.votes.filter(vote => vote.value === 1).length)
const notRecommendedCount = computed(() => props.votes.filter(vote => vote.value === -1).length)
</script>

<template>
  <div class="flex flex-wrap gap-3">
    <v-btn
        :aria-pressed="myVote?.value === 1"
        :variant="myVote?.value === 1 ? 'flat' : 'tonal'"
        class="grow basis-48"
        color="success"
        prepend-icon="mdi:check"
        @click="$emit('vote', 1)"
    >
      {{ t('stores.recommended') }} ({{ recommendedCount }})
    </v-btn>
    <v-btn
        :aria-pressed="myVote?.value === -1"
        :variant="myVote?.value === -1 ? 'flat' : 'tonal'"
        class="grow basis-48"
        color="error"
        prepend-icon="mdi:close"
        @click="$emit('vote', -1)"
    >
      {{ t('stores.notRecommended') }} ({{ notRecommendedCount }})
    </v-btn>
  </div>
</template>
