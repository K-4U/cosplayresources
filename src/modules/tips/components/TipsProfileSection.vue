<script lang="ts" setup>
import {computed, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {Can, useAbility} from '@casl/vue'
import type {AppAbility} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useSettingsStore} from '@/stores/settings'
import type {Schema} from '@amplify/data/resource'

const props = defineProps<{ userId: string }>()

const {can} = useAbility<AppAbility>()
const permission = {action: 'read', subject: 'Tip'} as const
const permitted = computed(() => can(permission.action, permission.subject))

const {t} = useI18n()
const client = useData()
const settings = useSettingsStore()

const items = ref<Schema['Tip']['type'][]>([])
const loading = ref(true)

function truncate(text?: string | null, limit = 200) {
  if (!text) return ''
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

onMounted(async () => {
  if (!permitted.value) return
  try {
    const res = await client.models.Tip.list({
      filter: {owner: {contains: props.userId}, published: {eq: true}}
    })
    items.value = res.data
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <Can :I="permission.action" :a="permission.subject">
  <v-card class="glass-card mb-4" elevation="0">
    <v-card-text class="pa-6">
      <div class="d-flex align-center ga-2 mb-4">
        <v-icon color="secondary">mdi:lightbulb-outline</v-icon>
        <span class="text-title-large font-weight-bold">{{ t('publicProfile.tabs.tips') }}</span>
        <v-chip v-if="!loading" color="secondary" size="small" variant="tonal">{{ items.length }}</v-chip>
        <v-spacer/>
        <ViewModeToggle v-if="items.length" v-model="settings.tipsViewMode"/>
      </div>

      <template v-if="loading">
        <v-skeleton-loader v-for="i in 2" :key="`tip-sk-${i}`" class="mb-3" type="article"/>
      </template>
      <template v-else-if="items.length">
        <v-row v-if="settings.tipsViewMode === 'grid'" dense>
          <v-col v-for="tip in items" :key="tip.id" cols="12" md="4" sm="6">
            <v-card class="h-100" rounded="xl" variant="tonal">
              <v-card-title class="text-body-large font-weight-semibold pb-1">{{ tip.title }}</v-card-title>
              <v-card-text class="text-medium-emphasis pt-0">{{ truncate(tip.content, 120) }}</v-card-text>
              <v-card-actions class="px-4 pb-3">
                <v-btn :to="`/tips/${tip.id}`" color="secondary" size="small" variant="text">
                  {{ t('publicProfile.actions.viewTip') }}
                </v-btn>
              </v-card-actions>
            </v-card>
          </v-col>
        </v-row>
        <template v-else>
          <v-card v-for="tip in items" :key="tip.id" class="mb-3" rounded="xl" variant="tonal">
            <v-card-title class="text-body-large font-weight-semibold pb-1">{{ tip.title }}</v-card-title>
            <v-card-text class="text-medium-emphasis pt-0">{{ truncate(tip.content) }}</v-card-text>
            <v-card-actions class="px-4 pb-3">
              <v-btn :to="`/tips/${tip.id}`" color="secondary" size="small" variant="text">
                {{ t('publicProfile.actions.viewTip') }}
              </v-btn>
            </v-card-actions>
          </v-card>
        </template>
      </template>
      <v-empty-state v-else
                     :text="t('publicProfile.empty.tipsText')"
                     :title="t('publicProfile.empty.tipsTitle')"
                     icon="mdi:lightbulb-off-outline"/>
    </v-card-text>
  </v-card>
  </Can>
</template>
