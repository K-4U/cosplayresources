<script lang="ts" setup>
import type {FieldKind, SuggestionValue} from '../core'
import FeedbackDiffChips from './FeedbackDiffChips.vue'
import FeedbackDiffPair from './FeedbackDiffPair.vue'
import FeedbackDiffWords from './FeedbackDiffWords.vue'

/**
 * Today's value next to the suggested one, for ONE field, in the form that field reads best in: words marked in a long
 * text (`words`), added and removed chips in a list, a label next to a label for an option or a short text. A module's
 * own diff component (`FeedbackTarget.components.Diff`) works out the two values and the words for them, then hands them here.
 */
const props = defineProps<{
  kind: FieldKind
  current: SuggestionValue
  proposed: SuggestionValue
  /** A long free text (a description): show the words that changed instead of the two texts side by side. */
  words?: boolean
  /** The words for one stored value: an option's label, a tag's name. Defaults to the value itself. */
  labelOf?: (value: string) => string
}>()

const label = (value: string) => props.labelOf?.(value) ?? value
const asText = (value: SuggestionValue) => (typeof value === 'string' ? value : '')
const asList = (value: SuggestionValue) => (Array.isArray(value) ? value : [])
</script>

<template>
  <FeedbackDiffWords v-if="words && kind === 'text'" :after="asText(proposed)" :before="asText(current)"/>
  <FeedbackDiffChips v-else-if="kind === 'list'" :after="asList(proposed)" :before="asList(current)" :label-of="label"/>
  <FeedbackDiffPair v-else-if="kind === 'option'" :after="asText(proposed) && label(asText(proposed))" :before="asText(current) && label(asText(current))"/>
  <FeedbackDiffPair v-else :after="asText(proposed)" :before="asText(current)"/>
</template>
