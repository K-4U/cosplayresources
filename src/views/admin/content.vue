<script setup lang="ts">
import {onMounted, ref} from 'vue'
import type {Schema} from '../../../amplify/data/resource.ts'
import {useToastStore} from '../../stores/toast'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'
import ConfirmDialog from '../../components/ui/ConfirmDialog.vue'

const {t} = useI18n()
const client = useData()
const toast = useToastStore()
const categories = ref<Schema['StoreCategory']['type'][]>([])
const newCategoryName = ref('')
const loading = ref(false)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.content.breadcrumb'), disabled: true}
]

async function fetchCategories() {
  loading.value = true
  try {
    const {data} = await client.models.StoreCategory.list({})
    categories.value = data
  } catch (err) {
    console.error('Fetch categories error:', err)
  } finally {
    loading.value = false
  }
}

async function addCategory() {
  if (!newCategoryName.value) return
  loading.value = true
  try {
    await client.models.StoreCategory.create({name: newCategoryName.value}, {authMode: 'userPool'})
    newCategoryName.value = ''
    toast.success(t('admin.content.addSuccess'))
    await fetchCategories()
  } catch (err: any) {
    console.error('Add category error:', err)
    toast.error(t('admin.content.addFailed') + ': ' + (err.message || ''))
  } finally {
    loading.value = false
  }
}

async function deleteCategory(id: string) {
  try {
    await client.models.StoreCategory.delete({id}, {authMode: 'userPool'})
    toast.success(t('admin.content.deleteSuccess'))
    await fetchCategories()
  } catch (err: any) {
    console.error('Delete category error:', err)
    toast.error(t('admin.content.deleteFailed') + ': ' + (err.message || ''))
  }
}

onMounted(fetchCategories)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-6">{{ t('admin.content.title') }}</h1>

        <v-row>
          <v-col cols="12" md="6">
            <v-card :loading="loading" class="glass-card" elevation="0">
              <v-card-title class="pa-4">{{ t('admin.content.categories') }}</v-card-title>
              <v-card-text>
                <v-row class="mb-4">
                  <v-col>
                    <v-text-field
                      v-model="newCategoryName"
                      :label="t('admin.content.newCategory')"
                      variant="outlined"
                      density="compact"
                      hide-details
                    ></v-text-field>
                  </v-col>
                  <v-col cols="auto">
                    <v-btn color="primary" rounded="lg" @click="addCategory">{{
                        t('admin.content.addCategory')
                      }}
                    </v-btn>
                  </v-col>
                </v-row>

                <v-list border rounded="lg">
                  <v-list-item v-for="cat in categories" :key="cat.id">
                    <v-list-item-title>{{ cat.name }}</v-list-item-title>
                    <template v-slot:append>
                      <ConfirmDialog :message="t('admin.content.deleteConfirm')" @confirm="deleteCategory(cat.id)">
                        <template #activator="{props: dp}">
                          <v-btn v-bind="dp" icon="mdi-delete" variant="text" color="error"/>
                        </template>
                      </ConfirmDialog>
                    </template>
                  </v-list-item>
                </v-list>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>
      </v-col>
    </v-row>
  </v-container>
</template>
