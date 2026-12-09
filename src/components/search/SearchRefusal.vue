<script lang="ts" setup>
import {computed, onBeforeUnmount, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {SearchRefusal} from '@/utils/search'

/** What the Lambda refused and why, in words: too short, too long, or too many searches (with a countdown to the next try). */
const props = defineProps<{
  refusal: SearchRefusal
  /** Seconds until the limit window is over (RATE_LIMITED only). */
  retryAfter?: number | null
  minChars: number
  maxChars: number
}>()

const emit = defineEmits<{
  retry: []
}>()

const {t} = useI18n()

const remaining = ref(Math.max(0, props.retryAfter ?? 0))
let timer: ReturnType<typeof setInterval> | undefined
if (props.refusal === 'RATE_LIMITED' && remaining.value > 0) {
  timer = setInterval(() => {
    remaining.value -= 1
    if (remaining.value <= 0) clearInterval(timer)
  }, 1000)
}
onBeforeUnmount(() => clearInterval(timer))

const message = computed(() => {
  if (props.refusal === 'QUERY_TOO_SHORT') return t('search.too.short.label', {count: props.minChars})
  if (props.refusal === 'QUERY_TOO_LONG') return t('search.too.long.label', {count: props.maxChars})
  return t('search.rate.limited.label', {seconds: props.retryAfter ?? 0})
})

const title = computed(() => {
  if (props.refusal === 'QUERY_TOO_SHORT') return t('search.too.short.title')
  if (props.refusal === 'QUERY_TOO_LONG') return t('search.too.long.title')
  return t('search.rate.limited.title')
})
</script>

<template>
  <v-empty-state :title="title" icon="mdi:text-search-variant">
    <template #text>
      <p class="m-0" role="status">{{ message }}</p>
    </template>
    <template v-if="refusal === 'RATE_LIMITED'" #actions>
      <v-btn :disabled="remaining > 0" variant="outlined" @click="emit('retry')">
        {{ remaining > 0 ? t('search.retry.in', {seconds: remaining}) : t('search.retry.label') }}
      </v-btn>
    </template>
  </v-empty-state>
</template>
