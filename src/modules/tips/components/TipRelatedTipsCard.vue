<script lang="ts" setup>
import {tipPath} from '@/utils/slugRoute'
import {computed} from 'vue'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import RelatedItemsCard from '@/components/ui/RelatedItemsCard.vue'
import {useSimilarTips} from '@/modules/tips/composables/useSimilarTips'
import type {TipTagLookup} from '@/modules/tips/utils/tipTags'
import {useTipLabels} from '@/modules/tips/composables/useTipLabels'

const props = defineProps<{
  tip: Schema['Tip']['type'] & {
    tagIds?: (string | null)[] | null
    requiredMaterials?: (string | null)[] | null
  }
  /** For the words on the tags it shares with other tips. */
  tagLookup: TipTagLookup
}>()

const {t} = useI18n()
const {timeLabel} = useTipLabels()
const {similarTips} = useSimilarTips(() => props.tip, () => props.tagLookup)

const items = computed(() => similarTips.value.map(({tip, shared}) => ({
  id: tip.id,
  to: tipPath(tip),
  title: tip.title ?? '',
  subtitle: [shared.join(', '), tip.timeRequired && timeLabel(tip.timeRequired)],
})))
</script>

<template>
  <RelatedItemsCard
      :empty-text="t('tips.related.tips.empty')"
      :heading="t('tips.related.tips.heading')"
      :items="items"
      :view-all-label="t('tips.view.all.tips')"
      icon="mdi:lightbulb-outline"
      view-all-to="/tips"
  />
</template>
