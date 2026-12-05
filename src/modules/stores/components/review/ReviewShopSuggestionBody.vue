<script lang="ts" setup>
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {RejectReason, StoreRecord} from '../../composables/storeQueue'
import type {LocationSuggestionRecord} from '../../composables/useStoreLocations'
import {cityLine, locationTitle, mapsUrl, streetLine} from '../../utils/location'
import ReviewRow from './ReviewRow.vue'

/** A suggested shop address: approve it, or reject it with a reason and an optional note for the person. */
defineProps<{
  item: LocationSuggestionRecord
  /** The queue row contract (see `FeedbackQueueSource`): every store by id. */
  entities: Map<string, StoreRecord>
  context?: Record<string, unknown>
  busy?: boolean
}>()

const emit = defineEmits<{
  (e: 'decide', action: 'approve'): void
  (e: 'decide', action: 'reject', reason: RejectReason, note: string): void
}>()

const {t} = useI18n()

const REASONS: RejectReason[] = ['duplicate', 'not_a_shop', 'wrong_address', 'other']
const rejecting = ref(false)
const rejectReason = ref<RejectReason>('not_a_shop')
const rejectNote = ref('')

function startReject() {
  rejectReason.value = 'not_a_shop'
  rejectNote.value = ''
  rejecting.value = true
}

function confirmReject() {
  emit('decide', 'reject', rejectReason.value, rejectNote.value)
  rejecting.value = false
}
</script>

<template>
  <ReviewRow :created-at="item.createdAt" :store-id="item.storeId" :stores="entities" kind="shopSuggestion">
    <template v-if="item.label" #title-extra>
      <span class="font-normal text-medium-emphasis"> · {{ locationTitle(item) }}</span>
    </template>

    <p class="m-0">{{ streetLine(item) }}, {{ cityLine(item) }}</p>
    <a :href="mapsUrl(item)" class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2" rel="noopener noreferrer" target="_blank">
      {{ t('stores.locations.openInMaps') }}<v-icon size="13">mdi:open-in-new</v-icon>
    </a>

    <template v-if="!rejecting" #actions>
      <div class="flex gap-2">
        <v-btn :disabled="busy" color="success" prepend-icon="mdi:check" size="small" @click="emit('decide', 'approve')">{{ t('stores.admin.approve') }}</v-btn>
        <v-btn :disabled="busy" color="error" prepend-icon="mdi:close" size="small" @click="startReject">{{ t('stores.admin.reject') }}</v-btn>
      </div>
    </template>

    <template v-if="rejecting" #footer>
      <div class="mt-4 border-t border-line pt-4">
        <v-radio-group v-model="rejectReason" :aria-label="t('stores.admin.rejectReason')" density="compact" hide-details inline>
          <v-radio v-for="reason in REASONS" :key="reason" :label="t(`stores.locations.rejectReasons.${reason}`)" :value="reason"/>
        </v-radio-group>
        <v-text-field v-model="rejectNote" :label="t('stores.admin.rejectNote')" class="mt-2" density="compact" hide-details maxlength="200" variant="outlined"/>
        <div class="mt-3 flex justify-end gap-2">
          <v-btn size="small" @click="rejecting = false">{{ t('common.cancel') }}</v-btn>
          <v-btn color="error" size="small" @click="confirmReject">{{ t('stores.admin.confirmReject') }}</v-btn>
        </div>
      </div>
    </template>
  </ReviewRow>
</template>
