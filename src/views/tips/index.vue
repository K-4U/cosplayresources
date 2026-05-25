<script setup lang="ts">
import {onMounted, ref} from 'vue'
import type {Schema} from '../../../amplify/data/resource'
import {useAuth} from '../../modules/auth/composables/useAuth'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import {useSettingsStore} from '../../stores/settings'
import AppBreadcrumbs from '../../components/AppBreadcrumbs.vue'
import TipGridView from '../../modules/tips/components/TipGridView.vue'
import TipListView from '../../modules/tips/components/TipListView.vue'

const {t} = useI18n()
const client = useData()
const {user} = useAuth()
const settings = useSettingsStore()
const tips = ref<Schema['Tip']['type'][]>([])
const loading = ref(true)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('tips.breadcrumb'), disabled: true}
]

async function fetchTips() {
  loading.value = true
  try {
    const {data} = await client.models.Tip.list({})
    tips.value = data
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchTips)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row>
      <v-col class="d-flex align-center mb-4 flex-wrap gap-2" cols="12">
        <h1 class="text-h3 font-weight-black">
          {{ t('tips.title').split(' & ')[0] }} &amp;
          <span class="text-primary">{{ t('tips.title').split(' & ')[1] }}</span>
        </h1>
        <v-spacer></v-spacer>

        <!-- View toggle -->
        <v-btn-toggle
            v-model="settings.tipsViewMode"
            color="primary"
            density="compact"
            mandatory
            rounded="lg"
            variant="outlined"
        >
          <v-btn icon="mdi-view-grid" size="small" value="grid"></v-btn>
          <v-btn icon="mdi-view-list" size="small" value="list"></v-btn>
        </v-btn-toggle>

        <v-btn
          v-if="user"
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          to="/tips/add"
          rounded="xl"
          class="text-none font-weight-bold"
        >
          {{ t('tips.addTip') }}
        </v-btn>
      </v-col>

      <v-col v-if="loading" cols="12" class="text-center pa-12">
        <v-progress-circular indeterminate color="primary"></v-progress-circular>
      </v-col>

      <v-col v-else-if="tips.length > 0" cols="12">
        <TipGridView v-if="settings.tipsViewMode === 'grid'" :tips="tips"/>
        <TipListView v-else :tips="tips"/>
      </v-col>

      <v-col v-else cols="12" class="text-center pa-12">
        <v-icon size="64" color="grey">mdi-lightbulb-off</v-icon>
        <p class="mt-4">{{ t('tips.noTips') }}</p>
      </v-col>
    </v-row>
  </v-container>
</template>
