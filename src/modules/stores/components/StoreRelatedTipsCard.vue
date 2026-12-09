<script setup lang="ts">
import {tipPath} from '@/utils/slugRoute'
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import RelatedItemsCard from '@/components/ui/RelatedItemsCard.vue'
import {useRelatedTips} from '@/modules/stores/composables/useRelatedTips'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'

const props = defineProps<{
  store: Schema['Store']['type']
}>()

const {t} = useI18n()
const {timeLabel} = useTipLabels()
const {relatedTips} = useRelatedTips(() => props.store)

const items = computed(() => relatedTips.value.map(({tip, sharedMaterials}) => ({
  id: tip.id,
  to: tipPath(tip),
  title: tip.title ?? '',
  subtitle: [sharedMaterials.join(', '), tip.timeRequired && timeLabel(tip.timeRequired)],
})))
</script>

<template>
  <RelatedItemsCard
      :empty-text="t('stores.related.tips.empty')"
      :heading="t('stores.related.tips.heading')"
      :items="items"
      :view-all-label="t('stores.view.all.tips')"
      icon="mdi:lightbulb-outline"
      view-all-to="/tips"
  />
</template>
