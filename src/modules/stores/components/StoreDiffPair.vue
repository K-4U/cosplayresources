<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

defineProps<{
  /** The words for the value now and the suggested one; empty means "none". */
  before: string
  after: string
}>()

const {t} = useI18n()
</script>

<template>
  <dl class="m-0 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
    <div class="min-w-0">
      <dt class="text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ t('stores.feedback.diff.now') }}</dt>
      <dd class="m-0 break-words text-medium-emphasis">{{ before || t('stores.feedback.diff.none') }}</dd>
    </div>
    <div class="min-w-0">
      <dt class="text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ t('stores.feedback.diff.suggested') }}</dt>
      <dd class="m-0 font-semibold break-words">{{ after || t('stores.feedback.diff.none') }}</dd>
    </div>
  </dl>
</template>
