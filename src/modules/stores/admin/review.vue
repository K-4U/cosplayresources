<script lang="ts" setup>
definePage({
  meta: {
    action: 'review',
    subject: 'Store',
    adminCard: {
      icon: 'mdi:map-marker-check-outline',
      title: 'Shop addresses',
      description: 'Review suggested shops and reports on shop addresses',
    },
  },
})
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useLocationModeration, type RejectReason} from '@/modules/stores/composables/useLocationModeration'
import {cityLine, locationTitle, mapsUrl, streetLine} from '@/modules/stores/utils/location'
import {useToastStore} from '@/stores/toast'
import {formatDate} from '@/utils/dateFormat'

const {t} = useI18n()
const toast = useToastStore()
const moderation = useLocationModeration()
const {suggestions, flags, locations, storeNames, loading, failed, pendingCount} = moderation

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('stores.admin.locationsTitle'), disabled: true},
])

const REASONS: RejectReason[] = ['duplicate', 'not_a_shop', 'wrong_address', 'other']
const rejecting = ref<string | null>(null)
const rejectReason = ref<RejectReason>('not_a_shop')
const rejectNote = ref('')

function startReject(id: string) {
  rejecting.value = id
  rejectReason.value = 'not_a_shop'
  rejectNote.value = ''
}

async function run(action: () => Promise<boolean>, success: string) {
  if (await action()) toast.success(success)
  else toast.error(t('stores.locations.errors.FAILED'))
}

const approve = (id: string) => run(() => moderation.decide(id, 'approve'), t('stores.admin.approved'))
async function confirmReject() {
  const id = rejecting.value
  if (!id) return
  await run(() => moderation.decide(id, 'reject', rejectReason.value, rejectNote.value), t('stores.admin.rejected'))
  rejecting.value = null
}
const dismissFlag = (id: string) => run(() => moderation.resolve(id, 'dismissed'), t('stores.admin.flagDismissed'))
const removeFlagged = (id: string) => run(() => moderation.resolve(id, 'removed'), t('stores.admin.flagRemoved'))

const storeName = (id: string) => storeNames.value.get(id) || id

onMounted(moderation.load)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <header class="mb-6 flex flex-wrap items-center gap-3">
      <h1 class="m-0 text-[28px] leading-9 font-heading">{{ t('stores.admin.locationsTitle') }}</h1>
      <v-chip v-if="pendingCount" color="warning" size="small" variant="tonal">{{ t('stores.admin.pending', {count: pendingCount}) }}</v-chip>
    </header>

    <div v-if="loading && !pendingCount" class="flex justify-center py-12"><v-progress-circular color="primary" indeterminate/></div>
    <v-alert v-else-if="failed" type="error" variant="tonal">{{ t('stores.loadFailed') }}</v-alert>

    <template v-else>
      <section :aria-label="t('stores.admin.suggestions')" class="mb-10">
        <h2 class="m-0 mb-3 flex items-center gap-2 text-lg font-heading font-bold">
          <v-icon color="primary" size="20">mdi:map-marker-plus-outline</v-icon>
          {{ t('stores.admin.suggestions') }} ({{ suggestions.length }})
        </h2>
        <p v-if="!suggestions.length" class="m-0 text-sm text-medium-emphasis">{{ t('stores.admin.noSuggestions') }}</p>
        <ul class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="item in suggestions" :key="item.id">
            <v-card class="p-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="m-0 text-sm font-bold">
                    <router-link :to="`/stores/${item.storeId}`" class="text-primary">{{ storeName(item.storeId) }}</router-link>
                    <span v-if="item.label" class="font-normal text-medium-emphasis"> · {{ locationTitle(item) }}</span>
                  </p>
                  <p class="m-0 text-sm">{{ streetLine(item) }}, {{ cityLine(item) }}</p>
                  <p class="m-0 mt-1 text-xs text-medium-emphasis">{{ formatDate(item.createdAt) }}</p>
                  <a :href="mapsUrl(item)" class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2" rel="noopener noreferrer" target="_blank">
                    {{ t('stores.locations.openInMaps') }}<v-icon size="13">mdi:open-in-new</v-icon>
                  </a>
                </div>
                <div v-if="rejecting !== item.id" class="flex gap-2">
                  <v-btn color="success" prepend-icon="mdi:check" size="small" @click="approve(item.id)">{{ t('stores.admin.approve') }}</v-btn>
                  <v-btn color="error" prepend-icon="mdi:close" size="small" @click="startReject(item.id)">{{ t('stores.admin.reject') }}</v-btn>
                </div>
              </div>

              <div v-if="rejecting === item.id" class="mt-4 border-t border-line pt-4">
                <v-radio-group v-model="rejectReason" :aria-label="t('stores.admin.rejectReason')" density="compact" hide-details inline>
                  <v-radio v-for="reason in REASONS" :key="reason" :label="t(`stores.locations.rejectReasons.${reason}`)" :value="reason"/>
                </v-radio-group>
                <v-text-field v-model="rejectNote" :label="t('stores.admin.rejectNote')" class="mt-2" density="compact" hide-details maxlength="200" variant="outlined"/>
                <div class="mt-3 flex justify-end gap-2">
                  <v-btn size="small" @click="rejecting = null">{{ t('common.cancel') }}</v-btn>
                  <v-btn color="error" size="small" @click="confirmReject">{{ t('stores.admin.confirmReject') }}</v-btn>
                </div>
              </div>
            </v-card>
          </li>
        </ul>
      </section>

      <section :aria-label="t('stores.admin.reports')">
        <h2 class="m-0 mb-3 flex items-center gap-2 text-lg font-heading font-bold">
          <v-icon color="primary" size="20">mdi:flag-outline</v-icon>
          {{ t('stores.admin.reports') }} ({{ flags.length }})
        </h2>
        <p v-if="!flags.length" class="m-0 text-sm text-medium-emphasis">{{ t('stores.admin.noReports') }}</p>
        <ul class="m-0 flex list-none flex-col gap-3 p-0">
          <li v-for="flag in flags" :key="flag.id">
            <v-card class="p-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="m-0 text-sm font-bold">
                    <router-link :to="`/stores/${flag.storeId}`" class="text-primary">{{ storeName(flag.storeId) }}</router-link>
                  </p>
                  <p v-if="locations.get(flag.locationId)" class="m-0 text-sm">
                    {{ streetLine(locations.get(flag.locationId)!) }}, {{ cityLine(locations.get(flag.locationId)!) }}
                  </p>
                  <p class="m-0 mt-1 text-sm">
                    <v-chip color="warning" size="x-small" variant="tonal">{{ t(`stores.locations.flagReasons.${flag.reason}`) }}</v-chip>
                    <span v-if="flag.note" class="ml-2">{{ flag.note }}</span>
                  </p>
                </div>
                <div class="flex gap-2">
                  <v-btn size="small" @click="dismissFlag(flag.id)">{{ t('stores.admin.dismiss') }}</v-btn>
                  <v-btn color="error" prepend-icon="mdi:delete-outline" size="small" @click="removeFlagged(flag.id)">{{ t('stores.admin.removeShop') }}</v-btn>
                </div>
              </div>
            </v-card>
          </li>
        </ul>
      </section>
    </template>
  </v-container>
</template>
