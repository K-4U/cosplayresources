<script lang="ts" setup>
definePage({meta: {action: 'update', subject: 'Store'}})
import {subject} from '@casl/ability'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import type {Schema} from '@amplify/data/resource'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useAuditLog} from '@/composables/useAuditLog'
import {useBackNavigation} from '@/composables/useBackNavigation'
import {useData} from '@/composables/useData'
import StoreFormFields from '@/modules/stores/components/StoreFormFields.vue'
import StoreUrlBar from '@/modules/stores/components/StoreUrlBar.vue'
import {useStoreForm} from '@/modules/stores/composables/useStoreForm'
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
const storeId = String((route.params as { id?: string }).id ?? '')
const fromAdmin = (route.query.from as string) === 'admin'
const {goBack: cancelEdit} = useBackNavigation(fromAdmin ? '/admin/stores' : `/stores/${storeId}`)

const store = ref<Schema['Store']['type'] | null>(null)
const tags = ref<Schema['StoreTag']['type'][]>([])
const pageLoading = ref(true)
const submitError = ref('')

const {
  url, name, description, faviconUrl, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
  errors, isSubmitting, handleSubmit, loadStore, collectData,
} = useStoreForm()
const storeSubject = (value: Schema['Store']['type']) => subject('Store', value) as any

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: name.value || store.value?.name || '...', to: `/stores/${storeId}`},
  {title: t('stores.editBreadcrumb'), disabled: true},
])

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
    loadStore(storeData)
  } catch (error) {
    captureHandledError(error, { context: 'StoreEdit.load' })
    console.error('Failed to load store:', error)
    await router.replace('/stores')
  } finally {
    pageLoading.value = false
  }
}

const submit = handleSubmit(async () => {
  submitError.value = ''

  try {
    const data = collectData()
    const {data: updatedStore} = await client.models.Store.update({
      id: storeId,
      ...data,
      // `null` clears a list on update; `undefined` would leave the stored value untouched.
      shipFrom: data.shipFrom ?? null,
      customerServiceLanguages: data.customerServiceLanguages ?? null,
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
  }
})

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
            <StoreUrlBar v-if="url" :favicon-url="faviconUrl" :name="name" :url="url"/>

            <v-text-field
                v-model="url"
                :label="t('stores.fieldUrl')"
                class="mb-4"
                :placeholder="t('stores.urlPlaceholder')"
                prepend-inner-icon="mdi:web"
                variant="outlined"
            />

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
            />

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
                :loading="isSubmitting"

                color="primary"
                prepend-icon="mdi:content-save"
                @click="submit"
            >
              {{ t('stores.saveStore') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
