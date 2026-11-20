<script lang="ts" setup>
import {nextTick, useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {FEATURED_FIELD_DOM_IDS} from '@/modules/featured/composables/useFeaturedForm'
import type {FeaturedFormProblem} from '@/modules/featured/composables/useFeaturedForm'

defineProps<{ problems: FeaturedFormProblem[] }>()

const {t} = useI18n()
const root = useTemplateRef<HTMLElement>('root')

/** Moves keyboard and screen reader focus to the summary (called after a failed submit). */
async function focus() {
  await nextTick()
  root.value?.focus()
}

function focusField(problem: FeaturedFormProblem) {
  document.getElementById(FEATURED_FIELD_DOM_IDS[problem.field])?.focus()
}

defineExpose({focus})
</script>

<template>
  <div v-if="problems.length" ref="root" class="tactile-card featured-error-summary pa-4" role="alert" tabindex="-1">
    <h2 class="text-title-medium text-error">{{ t('featured.admin.form.errorSummary', {count: problems.length}, problems.length) }}</h2>
    <ul class="mt-2 ps-5">
      <li v-for="problem in problems" :key="problem.field">
        <a :href="`#${FEATURED_FIELD_DOM_IDS[problem.field]}`" class="text-error" @click.prevent="focusField(problem)">
          {{ problem.message }}
        </a>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.featured-error-summary {
  border-color: rgb(var(--v-theme-error));
}
</style>
