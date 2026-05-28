<script setup lang="ts">
import {ref} from 'vue'
import {useRouter} from 'vue-router'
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
  {title: t('tips.breadcrumb'), to: '/tips'},
  {title: t('tips.shareBreadcrumb'), disabled: true}
]

const title = ref('')
const content = ref('')
const loading = ref(false)
const error = ref('')

async function handleSubmit() {
  if (!title.value || !content.value) {
    error.value = t('tips.validationRequired')
    return
  }

  loading.value = true
  error.value = ''

  try {
    await client.models.Tip.create({
      title: title.value,
      content: content.value
    }, { authMode: 'userPool' })
    toast.success(t('tips.shareSuccess'))
    router.push('/tips')
  } catch (err: any) {
    console.error(err)
    error.value = err.message || t('tips.shareFailed')
    toast.error(error.value)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" md="8">
        <v-card class="glass-card" elevation="0">
          <v-card-title class="text-h4 pa-6">{{ t('tips.shareTitle') }}</v-card-title>
          <v-card-text>
            <v-form @submit.prevent="handleSubmit">
              <v-text-field
                v-model="title"
                :label="t('tips.fieldTitle')"
                variant="outlined"
                required
                class="mb-2"
              ></v-text-field>

              <v-textarea
                v-model="content"
                :label="t('tips.fieldContent')"
                variant="outlined"
                rows="10"
                required
                class="mb-2"
              ></v-textarea>

              <v-alert v-if="error" class="mb-4" type="error" variant="tonal">{{ error }}</v-alert>

              <v-card-actions class="px-0">
                <v-btn :loading="loading" class="text-none font-weight-bold" color="primary" rounded="xl" size="large" type="submit"
                       variant="flat">
                  {{ t('tips.postTip') }}
                </v-btn>
                <v-btn class="text-none" size="large" to="/tips" variant="text">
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
