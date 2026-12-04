<script lang="ts" setup>
definePage({meta: {requiresAuth: true}})
import {computed, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ModuleSettingsCard from '@/components/settings/ModuleSettingsCard.vue'
import {MODULES} from '@/modules'
import {settingsCardsFor, splitIntoColumns} from '@/modules/settingsEntries'
import type {AppModule} from '@/modules/types'
import {useModuleSettingsStore} from '@/stores/moduleSettings'
import {useToastStore} from '@/stores/toast'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()
const {can} = useAbility()
const toast = useToastStore()
const router = useRouter()
const moduleSettings = useModuleSettingsStore()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('preferences.breadcrumb'), disabled: true},
])

// One card per module that contributes settings the user may see. Adding a module needs no change here.
const cards = computed(() => settingsCardsFor(MODULES as readonly AppModule[], can))
// Two columns, balanced by height. Below md they stack: first column, then second.
const columns = computed(() => splitIntoColumns(cards.value).filter(column => column.length > 0))

// Settings save by themselves, so there is no Save here; the password has its own page.
usePageActions(() => [
  {id: 'preferences.password', labelKey: 'preferences.password.breadcrumb', icon: 'mdi:lock-outline', keywordsKey: 'actions.keywords.password', run: () => router.push('/preferences/password')},
])

// Settings auto-save; a single toast per burst of changes.
let toastTimeout: number | undefined
watch(() => moduleSettings.changeCount, () => {
  window.clearTimeout(toastTimeout)
  toastTimeout = window.setTimeout(() => toast.success(t('preferences.saved')), 300)
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div>
      <header class="mb-8">
        <h1 class="m-0 text-3xl leading-tight font-bold md:text-4xl">{{ t('preferences.title') }}</h1>
        <p class="m-0 mt-2 text-base text-medium-emphasis">{{ t('preferences.subtitle') }}</p>
      </header>

      <div class="grid grid-cols-1 items-start gap-8 md:grid-cols-2">
        <!-- Each column hangs its cards on the one below. Stacked, the first column also hangs on the top of the second. -->
        <div
            v-for="(column, columnIndex) in columns"
            :key="columnIndex"
            :class="{'max-md:wired-stack-tail': columnIndex < columns.length - 1}"
            class="wired-stack flex min-w-0 flex-col gap-8"
        >
          <!-- Taped: the top card of each column. Stacked, only the very first one. -->
          <ModuleSettingsCard
              v-for="(card, cardIndex) in column"
              :key="card.module.key"
              :entries="card.entries"
              :module="card.module"
              :tape-from="columnIndex > 0 ? 'md' : undefined"
              :tape-seed="cardIndex === 0 ? `preferences-${columnIndex}` : undefined"
          />
        </div>
      </div>
    </div>
  </v-container>
</template>
