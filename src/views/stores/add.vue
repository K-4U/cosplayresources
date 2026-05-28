<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import type {Schema} from '../../../amplify/data/resource'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const router = useRouter()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('stores.breadcrumb'), to: '/stores'},
  {title: t('stores.addBreadcrumb'), disabled: true}
]

const categories = ref<Schema['StoreCategory']['type'][]>([])
const name = ref('')
const url = ref('')
const description = ref('')
const categoryId = ref('')
const loading = ref(false)
const error = ref('')

async function fetchCategories() {
  try {
    const {data} = await client.models.StoreCategory.list({})
    categories.value = data
  } catch (err) {
    console.error(err)
  }
}

async function handleSubmit() {
  if (!name.value || !url.value || !categoryId.value) {
    error.value = t('stores.validationRequired')
    return
  }

  loading.value = true
  error.value = ''

  try {
    await client.models.Store.create({
      name: name.value,
      url: url.value,
      description: description.value,
      storeCategoryId: categoryId.value
    }, { authMode: 'userPool' })
    toast.success(t('stores.saveSuccess'))
    router.push('/stores')
  } catch (err: any) {
    console.error(err)
    error.value = err.message || t('stores.saveFailed')
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}

onMounted(fetchCategories)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" md="8">
        <v-card class="glass-card" elevation="0">
          <v-card-title class="text-h4 pa-6">{{ t('stores.addTitle') }}</v-card-title>
          <v-card-text>
            <v-form @submit.prevent="handleSubmit">
              <v-text-field
                v-model="name"
                :label="t('stores.fieldName')"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-text-field
                v-model="url"
                :label="t('stores.fieldUrl')"
                placeholder="https://"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-select
                v-model="categoryId"
                :items="categories"
                item-title="name"
                item-value="id"
                :label="t('stores.fieldCategory')"
                variant="outlined"
                required
                class="mb-2"
              ></v-select>

              <v-textarea
                v-model="description"
                :label="t('stores.fieldDescription')"
                variant="outlined"
                auto-grow
                class="mb-2"
              ></v-textarea>

              <v-alert v-if="error" class="mb-4" type="error" variant="tonal">{{ error }}</v-alert>

              <v-card-actions class="px-0">
                <v-btn :loading="loading" class="text-none font-weight-bold" color="primary" rounded="xl" size="large" type="submit"
                       variant="flat">
                  {{ t('stores.saveResource') }}
                </v-btn>
                <v-btn class="text-none" size="large" to="/stores" variant="text">
                  {{ t('common.cancel') }}
                </v-btn>
              </v-card-actions>
            </v-form>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
