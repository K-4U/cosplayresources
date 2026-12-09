<script setup lang="ts">
import {computed, useId} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'

type Vote = Schema['Vote']['type']

const props = defineProps<{
  /** Every vote on this store (+1 = recommended, -1 = not recommended). */
  votes: Vote[]
  /** The signed-in user's own vote, if any. */
  myVote: Vote | null
  /** Voting is closed (the store has closed): the buttons stay, greyed out, with `disabledReason` under them. */
  disabled?: boolean
  /** Why voting is closed, in words: shown while `disabled`. */
  disabledReason?: string
  loading?: boolean
}>()

defineEmits<{
  vote: [value: 1 | -1]
}>()

const {t} = useI18n()

const reasonId = useId()
const recommendedCount = computed(() => props.votes.filter(vote => vote.value === 1).length)
const notRecommendedCount = computed(() => props.votes.filter(vote => vote.value === -1).length)
</script>

<template>
  <div class="flex flex-wrap gap-3">
    <v-btn
        :aria-describedby="disabled && disabledReason ? reasonId : undefined"
        :aria-pressed="myVote?.value === 1"
        :disabled="disabled || loading"
        :variant="myVote?.value === 1 ? 'flat' : 'tonal'"
        class="grow basis-48"
        color="success"
        prepend-icon="mdi:check"
        @click="$emit('vote', 1)"
    >
      {{ t('stores.recommended') }} ({{ recommendedCount }})
    </v-btn>
    <v-btn
        :aria-describedby="disabled && disabledReason ? reasonId : undefined"
        :aria-pressed="myVote?.value === -1"
        :disabled="disabled || loading"
        :variant="myVote?.value === -1 ? 'flat' : 'tonal'"
        class="grow basis-48"
        color="error"
        prepend-icon="mdi:close"
        @click="$emit('vote', -1)"
    >
      {{ t('stores.not.recommended') }} ({{ notRecommendedCount }})
    </v-btn>
    <p v-if="disabled && disabledReason" :id="reasonId" class="m-0 basis-full text-sm text-medium-emphasis">{{ disabledReason }}</p>
  </div>
</template>
