<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {isPublished} from '@/drafts/published'
import StoreUnpublishedDetails from './StoreUnpublishedDetails.vue'

/**
 * What a visitor needs to know before anything else on a store's page: it has closed, its website may be down, or (owner and
 * moderators only) it was taken offline and why. Words and an icon, never colour alone. Spec section 4.2.
 */
const props = defineProps<{
  store: {
    closedAt?: string | null
    websiteDownAt?: string | null
    published?: boolean | null
    unpublishedReason?: string | null
    unpublishedNote?: string | null
    duplicateOfStoreId?: string | null
  }
  /** The owner or a moderator: they may reopen a closed store and are told why it went offline. */
  canManage: boolean
  canSuggest?: boolean
  /** The reopen request is running. */
  busy?: boolean
}>()

const emit = defineEmits<{
  reopen: []
  suggestUrl: []
}>()

const {t} = useI18n()

type Variant = 'unpublished' | 'closed' | 'websiteDown'

/** One banner at a time: offline matters most to those who can fix it, a closed store wins over a website that may be down. */
const variant = computed<Variant | null>(() => {
  const store = props.store
  if (props.canManage && !isPublished(store) && store.unpublishedReason) return 'unpublished'
  if (store.closedAt) return 'closed'
  if (store.websiteDownAt) return 'websiteDown'
  return null
})

const LOOKS: Record<Variant, { icon: string; tone: string }> = {
  unpublished: {icon: 'mdi:eye-off-outline', tone: 'border-error/35 bg-error/6'},
  closed: {icon: 'mdi:store-off-outline', tone: 'border-line-strong bg-on-surface/5'},
  websiteDown: {icon: 'mdi:web-off', tone: 'border-warning/50 bg-warning/10'},
}
</script>

<template>
  <div v-if="variant" :class="LOOKS[variant].tone" class="mb-8 flex flex-wrap items-start gap-3 rounded-lg border p-4" role="status">
    <v-icon :icon="LOOKS[variant].icon" aria-hidden="true" class="mt-0.5" size="24"/>
    <div class="min-w-0 grow">
      <p class="m-0 font-bold">{{ t(`stores.feedback.banner.${variant}.title`) }}</p>
      <p class="m-0 mt-0.5 text-sm text-medium-emphasis">{{ t(`stores.feedback.banner.${variant}.text`) }}</p>
      <StoreUnpublishedDetails v-if="variant === 'unpublished'" :store="store" class="mt-2"/>
    </div>
    <v-btn v-if="variant === 'closed' && canManage" :loading="busy" prepend-icon="mdi:lock-open-outline" size="small" @click="emit('reopen')">
      {{ t('stores.feedback.banner.reopen') }}
    </v-btn>
    <v-btn v-else-if="variant === 'websiteDown' && canSuggest" prepend-icon="mdi:pencil-outline" size="small" @click="emit('suggestUrl')">
      {{ t('stores.feedback.banner.suggestUrl') }}
    </v-btn>
  </div>
</template>
