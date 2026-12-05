<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {REVIEW_KINDS, type ReviewEntry, type ReviewKind} from '../../composables/useReviewQueue'
import {REVIEW_KIND_ICON} from '../../utils/reviewKinds'

/** "All" plus one toggle per kind with its count; picking none shows everything, picking several shows those kinds. */
const props = defineProps<{
  entries: ReviewEntry[]
}>()

const kinds = defineModel<ReviewKind[]>('kinds', {required: true})

const {t} = useI18n()

const countOf = (kind: ReviewKind) => props.entries.filter(entry => entry.kind === kind).length
const isOn = (kind: ReviewKind) => kinds.value.includes(kind)
const toggle = (kind: ReviewKind) => {
  kinds.value = isOn(kind) ? kinds.value.filter(item => item !== kind) : [...kinds.value, kind]
}
</script>

<template>
  <div :aria-label="t('stores.review.filterLabel')" class="flex flex-wrap gap-2" role="group">
    <v-chip
        :aria-pressed="!kinds.length"
        :prepend-icon="!kinds.length ? 'mdi:check' : undefined"
        :variant="!kinds.length ? 'flat' : undefined"
        link
        role="button"
        @click="kinds = []"
    >
      {{ t('stores.review.all') }} <span class="ml-1 font-bold">{{ entries.length }}</span>
    </v-chip>
    <v-chip
        v-for="kind in REVIEW_KINDS"
        :key="kind"
        :aria-pressed="isOn(kind)"
        :prepend-icon="isOn(kind) ? 'mdi:check' : REVIEW_KIND_ICON[kind]"
        :variant="isOn(kind) ? 'flat' : undefined"
        link
        role="button"
        @click="toggle(kind)"
    >
      {{ t(`stores.review.kindsPlural.${kind}`) }} <span class="ml-1 font-bold">{{ countOf(kind) }}</span>
    </v-chip>
  </div>
</template>
