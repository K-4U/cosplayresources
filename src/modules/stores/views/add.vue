<script setup lang="ts">
definePage({meta: {action: 'create', subject: 'Store'}})
import {nextTick, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import MarkdownEditor from '@/components/ui/MarkdownEditor.vue'
import TagSelector from '@/components/ui/TagSelector.vue'
import StoreOptionChipGroup from '@/modules/stores/components/StoreOptionChipGroup.vue'
import {useStoreFieldOptions} from '@/modules/stores/composables/useStoreFieldOptions'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'
import type {Schema} from '@amplify/data/resource'
import {useAuditLog} from '@/composables/useAuditLog'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const client = useData()
const audit = useAuditLog()
const toast = useToastStore()
const router = useRouter()
const {
  priceRangeOptions,
  shippingTimeOptions,
  shipFromOptions,
  paymentMethodOptions,
  customerServiceLanguageOptions,
} = useStoreFieldOptions()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.addBreadcrumb'), disabled: true}
]

// Step tracking
const step = ref(1)

// Tags list
const tags = ref<Schema['StoreTag']['type'][]>([])

// Form fields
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

// UI state
const fetchLoading = ref(false)
const submitLoading = ref(false)
const urlError = ref('')
const urlUnreachable = ref(false)
const submitError = ref('')
const tagError = ref('')
const paymentError = ref('')
const urlField = ref<{ focus?: () => void } | null>(null)

watch(url, () => {
  urlUnreachable.value = false
  urlError.value = ''
})

watch(selectedTagIds, (value) => {
  if (value.length > 0) {
    tagError.value = ''
  }
})

watch(step, async (value) => {
  if (value !== 1) return
  await nextTick()
  urlField.value?.focus?.()
}, {immediate: true})

async function fetchTags() {
  try {
    const {data} = await client.models.StoreTag.list({})
    tags.value = data
  } catch (err) {
    captureHandledError(err, { context: 'StoreAdd.fetchTags' })
    console.error(err)
  }
}

async function fetchMetadata() {
  if (!url.value) {
    urlError.value = t('stores.urlRequired')
    return
  }

  // Prepend https:// if missing protocol
  let targetUrl = url.value.trim()
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = `https://${targetUrl}`
    url.value = targetUrl
  }

  // Client-side domain structure validation
  try {
    const parsed = new URL(targetUrl)
    const parts = parsed.hostname.split('.')
    const tld = parts[parts.length - 1]
    if (parts.length < 2 || tld.length < 2 || parts[0] === '') {
      urlError.value = t('stores.urlInvalidDomain')
      return
    }
  } catch (err) {
    captureHandledError(err, { context: 'StoreAdd.urlParse' })
    urlError.value = t('stores.urlInvalid')
    return
  }

  urlError.value = ''
  urlUnreachable.value = false
  fetchLoading.value = true

  try {
    const {data} = await client.queries.fetchUrlMetadata({url: targetUrl}, {authMode: 'userPool'})

    if (!data || (!data.title && !data.description)) {
      // Lambda couldn't reach the site — null response or no metadata retrieved
      urlUnreachable.value = true
      return
    }

    if (data.title) name.value = data.title
    if (data.description) description.value = data.description
    if (data.faviconUrl) faviconUrl.value = data.faviconUrl
    step.value = 2
  } catch (err) {
    captureHandledError(err, { context: 'StoreAdd.fetchMetadata' })
    console.error('Metadata fetch failed:', err)
    urlUnreachable.value = true
  } finally {
    fetchLoading.value = false
  }
}

function continueWithoutMetadata() {
  urlUnreachable.value = false
  step.value = 2
}

function handleUrlEnter() {
  if (urlUnreachable.value) {
    continueWithoutMetadata()
  } else {
    fetchMetadata()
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
    const {data: newStore} = await client.models.Store.create({
      name: name.value,
      url: url.value,
      description: description.value,
      faviconUrl: faviconUrl.value || undefined,
      priceRange: priceRange.value || undefined,
      shippingTime: shippingTime.value || undefined,
      shipFrom: shipFrom.value.length > 0 ? shipFrom.value : undefined,
      paymentMethods: paymentMethods.value,
      customerServiceLanguages: customerServiceLanguages.value.length > 0 ? customerServiceLanguages.value : undefined,
      tagIds: selectedTagIds.value,
    }, {authMode: 'userPool'})
    if (newStore) {
      await audit.log({
        entityType: 'Store',
        entityId: newStore.id,
        entityLabel: newStore.name,
        action: 'create',
        newValue: JSON.stringify({name: newStore.name, url: newStore.url})
      })
    }
    toast.success(t('stores.saveSuccess'))
    router.push(newStore ? `/stores/${newStore.id}` : '/stores')
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreAdd.submit' })
    console.error(err)
    submitError.value = err.message || t('stores.saveFailed')
    toast.error(submitError.value)
    submitLoading.value = false
  }
}

onMounted(fetchTags)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row align="stretch">
      <v-col cols="12" lg="8">
        <v-card class="">
          <v-card-title class="text-[28px] leading-9 font-heading p-6 pb-2">{{ t('stores.addTitle') }}</v-card-title>

          <v-stepper v-model="step" class="bg-transparent" elevation="0" flat>
            <v-stepper-header>
              <v-stepper-item
                  :complete="step > 1"
                  :title="t('stores.stepUrl')"
                  :value="1"
                  icon="mdi:web"
              />
              <v-divider/>
              <v-stepper-item
                  :complete="step > 2"
                  :title="t('stores.stepDetails')"
                  :value="2"
                  icon="mdi:store-edit-outline"
              />
            </v-stepper-header>

            <v-stepper-window>
              <v-stepper-window-item :value="1">
                <div class="p-4 md:p-6">
                  <p class="text-sm text-medium-emphasis mb-6">
                    {{ t('stores.stepUrlHint') }}
                  </p>
                  <v-text-field
                      ref="urlField"
                      v-model="url"
                      :error-messages="urlError"
                      :label="t('stores.fieldUrl')"
                      clearable
                      :placeholder="t('stores.urlPlaceholder')"
                      prepend-inner-icon="mdi:web"
                      variant="outlined"
                      @keydown.enter.prevent="handleUrlEnter"
                  />
                  <v-alert
                      v-if="urlUnreachable"
                      :title="t('stores.urlUnreachableTitle')"
                      class="mt-4"
                      type="warning"
                      variant="tonal"
                  >
                    {{ t('stores.urlUnreachableText') }}
                    <div class="mt-3">
                      <v-btn

                          color="warning"
                          size="small"
                          @click="continueWithoutMetadata"
                      >
                        {{ t('stores.continueAnyway') }}
                      </v-btn>
                    </div>
                  </v-alert>
                </div>
              </v-stepper-window-item>

              <v-stepper-window-item :value="2">
                <div class="p-4 md:p-6">
                  <!-- URL + favicon preview bar -->
                  <div class="flex items-center gap-3 mb-6 rounded-lg border border-primary/12 bg-primary/6 p-3">
                    <img
                        v-if="faviconUrl"
                        :alt="name"
                        :src="faviconUrl"
                        class="size-[18px] shrink-0 rounded-[2px] object-contain"
                        @error="($event.target as HTMLImageElement).style.display = 'none'"
                    />
                    <v-icon v-else color="primary" size="18">mdi:web</v-icon>
                    <span class="text-sm text-medium-emphasis truncate">{{ url }}</span>
                    <v-btn variant="text"
                        :title="t('stores.changeUrl')"
                        color="medium-emphasis"
                        density="compact"
                        icon="mdi:pencil"
                        size="x-small"
                        @click="step = 1"
                    />
                  </div>

                  <v-text-field
                      v-model="name"
                      :label="t('stores.fieldName')"
                      class="mb-4"
                      required
                      variant="outlined"
                      @keydown.enter.prevent="handleSubmit"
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
                </div>
              </v-stepper-window-item>
            </v-stepper-window>

            <v-stepper-actions>
              <template #prev>
                <v-btn
                    v-if="step === 1"
                    :disabled="false"
                   
                    color="error"
                    to="/stores"
                >
                  {{ t('common.cancel') }}
                </v-btn>
                <v-btn
                    v-else

                    prepend-icon="mdi:arrow-left"
                    @click="step = 1"
                >
                  {{ t('common.back') }}
                </v-btn>
              </template>
              <template #next>
                <v-btn
                    v-if="step === 1"
                    :loading="fetchLoading"

                    color="primary"
                    prepend-icon="mdi:magnify"
                    @click="fetchMetadata"
                >
                  {{ t('stores.fetchInfo') }}
                </v-btn>
                <v-btn
                    v-else
                    :disabled="false"
                    :loading="submitLoading"

                    color="primary"
                    prepend-icon="mdi:store-plus"
                    @click="handleSubmit"
                >
                  {{ t('stores.saveStore') }}
                </v-btn>
              </template>
            </v-stepper-actions>
          </v-stepper>
        </v-card>
      </v-col>
      <v-col class="hidden lg:flex items-end justify-center p-0" cols="4">
        <img :alt="t('common.galeAlt')" class="max-h-[70vh] w-full object-contain object-bottom" src="/gale.png"/>
      </v-col>
    </v-row>
  </v-container>
</template>
