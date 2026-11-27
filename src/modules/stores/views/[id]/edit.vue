<script lang="ts" setup>
definePage({meta: {action: 'update', subject: 'Store'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import TagSelector from '@/components/ui/TagSelector.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import StoreOptionChipGroup from '@/modules/stores/components/StoreOptionChipGroup.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import {useAuth} from '@/modules/users/composables/useAuth'
import {useToastStore} from '@/stores/toast'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()
const {user, checkStatus} = useAuth()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()
const storeId = String((route.params as { id?: string }).id ?? '')
const fromAdmin = (route.query.from as string) === 'admin'
const {goBack: cancelEdit} = useBackNavigation(fromAdmin ? '/admin/stores' : `/stores/${storeId}`)

const store = ref<Schema['Store']['type'] | null>(null)
const tags = ref<Schema['StoreTag']['type'][]>([])
const pageLoading = ref(true)
const submitLoading = ref(false)
const submitError = ref('')
const tagError = ref('')
const paymentError = ref('')

const url = ref('')
const name = ref('')
const description = ref('')
const faviconUrl = ref('')
const priceRange = ref<string | null>(null)
const selectedTagIds = ref<string[]>([])
const shippingTime = ref<string | null>(null)
const shipFrom = ref<string[]>([])
const paymentMethods = ref<string[]>([])
const customerServiceLanguages = ref<string[]>([])
const storeSubject = (value: Schema['Store']['type']) => subject('Store', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: name.value || store.value?.name || '...', to: `/stores/${storeId}`},
  {title: t('stores.editBreadcrumb'), disabled: true},
])

watch(selectedTagIds, (value) => {
  if (value.length > 0) {
    tagError.value = ''
  }
})

async function loadPage() {
  pageLoading.value = true
  try {
    await checkStatus({background: true})

    if (!user.value) {
      await router.replace('/login')
      return
    }

    const [{data: storeData}, {data: tagData}] = await Promise.all([
      client.models.Store.get({id: storeId}, {authMode: 'userPool'}),
      client.models.StoreTag.list({}),
    ])

    if (!storeData) {
      await router.replace('/stores')
      return
    }

    if (!can('update', storeSubject(storeData))) {
      await router.replace(`/stores/${storeId}`)
      return
    }

    store.value = storeData
    tags.value = tagData
    url.value = storeData.url ?? ''
    name.value = storeData.name ?? ''
    description.value = storeData.description ?? ''
    faviconUrl.value = storeData.faviconUrl ?? ''
    selectedTagIds.value = (storeData.tagIds ?? []).filter((tagId): tagId is string => !!tagId)
    priceRange.value = storeData.priceRange ?? null
    shippingTime.value = storeData.shippingTime ?? null
    shipFrom.value = Array.isArray(storeData.shipFrom)
        ? storeData.shipFrom.filter((v): v is string => v != null)
        : []
    paymentMethods.value = Array.isArray(storeData.paymentMethods)
        ? storeData.paymentMethods.filter((v): v is string => v != null)
        : []
    customerServiceLanguages.value = Array.isArray(storeData.customerServiceLanguages)
        ? storeData.customerServiceLanguages.filter((v): v is string => v != null)
        : []
  } catch (error) {
    captureHandledError(error, { context: 'StoreEdit.load' })
    console.error('Failed to load store:', error)
    await router.replace('/stores')
  } finally {
    pageLoading.value = false
  }
}

async function handleSubmit() {
  submitError.value = ''
  tagError.value = ''
  paymentError.value = ''

  if (!name.value) {
    submitError.value = t('stores.validationRequired')
    return
  }

  if (selectedTagIds.value.length === 0) {
    tagError.value = t('stores.validationTagRequired')
    return
  }

  if (paymentMethods.value.length === 0) {
    paymentError.value = t('stores.validationPaymentRequired')
    return
  }

  submitLoading.value = true

  try {
    const {data: updatedStore} = await client.models.Store.update({
      id: storeId,
      name: name.value,
      url: url.value,
      description: description.value,
      faviconUrl: faviconUrl.value || undefined,
      priceRange: priceRange.value || undefined,
      shippingTime: shippingTime.value || undefined,
      shipFrom: shipFrom.value.length > 0 ? shipFrom.value : null,
      paymentMethods: paymentMethods.value,
      customerServiceLanguages: customerServiceLanguages.value.length > 0 ? customerServiceLanguages.value : null,
      tagIds: selectedTagIds.value,
      owner: store.value?.owner ?? user.value?.userId,
    }, {authMode: 'userPool'})

    if (!updatedStore) {
      throw new Error(t('stores.updateFailed'))
    }

    await audit.log({
      entityType: 'Store',
      entityId: updatedStore.id,
      entityLabel: updatedStore.name,
      action: 'update',
      newValue: JSON.stringify({name: updatedStore.name, url: updatedStore.url}),
    })

    toast.success(t('stores.updateSuccess'))
    cancelEdit()
  } catch (error: any) {
    captureHandledError(error, { context: 'StoreEdit.submit' })
    console.error(error)
    submitError.value = error.message || t('stores.updateFailed')
    toast.error(submitError.value)
  } finally {
    submitLoading.value = false
  }
}

onMounted(loadPage)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="pageLoading" class="flex items-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <v-row v-else justify="center">
      <v-col cols="12" md="8">
        <v-card class="">
          <v-card-title class="text-[28px] leading-9 font-heading p-6 pb-2">{{ t('stores.editTitle') }}</v-card-title>
          <v-card-text class="p-4 md:p-6">
            <div v-if="url" class="flex items-center gap-3 mb-6 rounded-lg border border-primary/12 bg-primary/6 p-3">
              <img
                  v-if="faviconUrl"
                  :alt="name"
                  :src="faviconUrl"
                  class="size-[18px] shrink-0 rounded-[2px] object-contain"
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
              />
              <v-icon v-else color="primary" size="18">mdi:web</v-icon>
              <span class="text-sm text-medium-emphasis truncate">{{ url }}</span>
            </div>

            <v-text-field
                v-model="url"
                :label="t('stores.fieldUrl')"
                class="mb-4"
                :placeholder="t('stores.urlPlaceholder')"
                prepend-inner-icon="mdi:web"
                variant="outlined"
            />

            <v-text-field
                v-model="name"
                :label="t('stores.fieldName')"
                class="mb-4"
                required
                variant="outlined"
            />

            <TagSelector
                v-model="selectedTagIds"
                :error-messages="tagError"
                :label="t('stores.fieldTags')"
                :tags="tags"
                class="mb-4"
            />

            <v-divider class="mb-4"/>
            <div class="text-xs text-medium-emphasis font-medium mb-3">{{ t('stores.fieldLogistics') }}</div>
            <StoreOptionChipGroup
                v-model="priceRange"
                :label="t('stores.filterPriceRangeHeading')"
                :options="priceRangeOptions"
                class="mb-4"
            />
            <StoreOptionChipGroup
                v-model="shippingTime"
                :label="t('stores.filterShippingTimeHeading')"
                :options="shippingTimeOptions"
                class="mb-4"
            />
            <StoreOptionChipGroup
                v-model="shipFrom"
                :label="t('stores.filterShipFromHeading')"
                :options="shipFromOptions"
                class="mb-4"
                multiple
            />
            <StoreOptionChipGroup
                v-model="paymentMethods"
                :error="paymentError"
                :label="`${t('stores.paymentMethodsHeading')} *`"
                :options="paymentMethodOptions"
                class="mb-4"
                multiple
            />
            <StoreOptionChipGroup
                v-model="customerServiceLanguages"
                :label="t('stores.customerServiceLanguagesHeading')"
                :options="customerServiceLanguageOptions"
                class="mb-4"
                multiple
            />
            <v-divider class="mb-4"/>

            <div class="mb-4">
              <div class="text-xs text-medium-emphasis mb-1 ml-1">{{ t('stores.fieldDescription') }}</div>
              <MarkdownEditor
                  v-model="description"
                  :aria-label="t('stores.fieldDescription')"
                  :disabled="submitLoading"
                  :placeholder="t('stores.fieldDescriptionHint')"
              />
            </div>

            <v-alert v-if="submitError" class="mb-4" type="error" variant="tonal">{{ submitError }}</v-alert>
          </v-card-text>

          <v-card-actions class="px-6 pb-6 pt-0 gap-3">
            <v-btn
                @click="cancelEdit"
            >
              {{ t('common.cancel') }}
            </v-btn>
            <v-spacer/>
            <v-btn
                :loading="submitLoading"

                color="primary"
                prepend-icon="mdi:content-save"
                @click="handleSubmit"
            >
              {{ t('stores.saveStore') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
