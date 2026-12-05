<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {wordDiff} from '../utils/suggestionDiff'

const props = defineProps<{ before: string; after: string }>()

const {t} = useI18n()
const parts = computed(() => wordDiff(props.before, props.after))
</script>

<template>
  <!-- Never colour alone: an insert is underlined, a removal struck through, and a screen reader hears which is which. -->
  <p class="m-0 text-sm break-words whitespace-pre-wrap">
    <template v-for="(part, index) in parts" :key="index">
      <ins v-if="part.kind === 'added'" class="font-semibold underline decoration-2 underline-offset-2">
        <span class="sr-only">{{ t('stores.feedback.diff.added') }}: </span>{{ part.text }}
      </ins>
      <del v-else-if="part.kind === 'removed'" class="text-medium-emphasis line-through decoration-2">
        <span class="sr-only">{{ t('stores.feedback.diff.removed') }}: </span>{{ part.text }}
      </del>
      <template v-else>{{ part.text }}</template>
    </template>
  </p>
</template>
