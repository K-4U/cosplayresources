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
import StoreEditorCard from '@/modules/stores/components/StoreEditorCard.vue'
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

const {
  url, name, description, priceRange, tagIds, shippingTime, shipFrom, paymentMethods, customerServiceLanguages,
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
    toast.error(error.message || t('stores.updateFailed'))
  }
})

onMounted(loadPage)
</script>

<template>
  <v-container class="py-8">
    <!-- Breadcrumbs on the left, back button on the right -->
    <div class="mb-8 flex items-center justify-between gap-3 max-md:justify-start">
      <AppBreadcrumbs :items="breadcrumbs" class="min-w-0 max-md:hidden" flush/>
      <v-btn class="shrink-0" prepend-icon="mdi:arrow-left" @click="cancelEdit">
        {{ t('common.back') }}
      </v-btn>
    </div>

    <StoreEditorCard
        v-if="!pageLoading"
        v-model:customer-service-languages="customerServiceLanguages"
        v-model:description="description"
        v-model:name="name"
        v-model:payment-methods="paymentMethods"
        v-model:price-range="priceRange"
        v-model:ship-from="shipFrom"
        v-model:shipping-time="shippingTime"
        v-model:tag-ids="tagIds"
        v-model:tags="tags"
        :card-title="t('stores.editTitle')"
        :disabled="isSubmitting"
        :errors="errors"
        @submit="submit"
    >
      <template #url>
        <v-text-field
            v-model="url"
            :label="t('stores.fieldUrl')"
            :placeholder="t('stores.urlPlaceholder')"
            class="mb-4"
            hide-details="auto"
            prepend-inner-icon="mdi:web"
            variant="outlined"
        />
      </template>

      <template #cancel>
        <v-btn :aria-label="t('common.cancel')" icon="mdi:close" size="default" @click="cancelEdit"></v-btn>
      </template>

      <template #actions>
        <v-btn :loading="isSubmitting" color="primary" prepend-icon="mdi:content-save" @click="submit">
          {{ t('stores.saveStore') }}
        </v-btn>
      </template>
    </StoreEditorCard>

    <div v-else class="flex justify-center py-12">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>
  </v-container>
</template>
