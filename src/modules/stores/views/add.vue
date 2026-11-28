<script setup lang="ts">
definePage({meta: {action: 'create', subject: 'Store'}})
import {nextTick, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import StoreFormFields from '@/modules/stores/components/StoreFormFields.vue'
import StoreUrlBar from '@/modules/stores/components/StoreUrlBar.vue'
import {normalizeStoreUrl, STORE_FORM_URL_STEP, useStoreForm} from '@/modules/stores/composables/useStoreForm'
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

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.addBreadcrumb'), disabled: true}
]

// Step tracking
const step = ref(STORE_FORM_URL_STEP)

const tags = ref<Schema['StoreTag']['type'][]>([])

const {
  url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
  errors, isSubmitting, validate, handleSubmit, collectData,
} = useStoreForm(step)

// UI state
const fetchLoading = ref(false)
const urlUnreachable = ref(false)
const submitError = ref('')
const urlField = ref<{ focus?: () => void } | null>(null)

watch(url, () => {
  urlUnreachable.value = false
})

watch(step, async (value) => {
  if (value !== STORE_FORM_URL_STEP) return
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
  const {valid} = await validate()
  if (!valid) return

  url.value = normalizeStoreUrl(url.value)
  urlUnreachable.value = false
  fetchLoading.value = true

  try {
    const {data} = await client.queries.fetchUrlMetadata({url: url.value}, {authMode: 'userPool'})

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

const submit = handleSubmit(async () => {
  submitError.value = ''

  try {
    const {data: newStore} = await client.models.Store.create(collectData(), {authMode: 'userPool'})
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
    await router.push(newStore ? `/stores/${newStore.id}` : '/stores')
  } catch (err: any) {
    captureHandledError(err, { context: 'StoreAdd.submit' })
    console.error(err)
    submitError.value = err.message || t('stores.saveFailed')
    toast.error(submitError.value)
  }
})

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
                      :error-messages="errors.url"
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
                  <StoreUrlBar :favicon-url="faviconUrl" :name="name" :url="url">
                    <v-btn variant="text"
                        :title="t('stores.changeUrl')"
                        color="medium-emphasis"
                        density="compact"
                        icon="mdi:pencil"
                        size="x-small"
                        @click="step = 1"
                    />
                  </StoreUrlBar>

                  <StoreFormFields
                      v-model:customer-service-languages="customerServiceLanguages"
                      v-model:description="description"
                      v-model:name="name"
                      v-model:payment-methods="paymentMethods"
                      v-model:price-range="priceRange"
                      v-model:ship-from="shipFrom"
                      v-model:shipping-time="shippingTime"
                      v-model:tag-ids="tagIds"
                      :disabled="isSubmitting"
                      :errors="errors"
                      :tags="tags"
                      @submit="submit"
                  />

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
                    :loading="isSubmitting"

                    color="primary"
                    prepend-icon="mdi:store-plus"
                    @click="submit"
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
