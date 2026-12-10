<script lang="ts" setup>
definePage({meta: {titleKey: 'preferences.title', requiresAuth: true, pageKey: 'preferences'}})
import {computed, nextTick, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import {useDisplay} from 'vuetify'
import {useAbility} from '@casl/vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ModuleSettingsCard from '@/components/settings/ModuleSettingsCard.vue'
import SettingsTabList from '@/components/settings/SettingsTabList.vue'
import {getEnabledModules} from '@/modules'
import {settingsTabsFor} from '@/modules/settingsEntries'
import {useModuleSettingsStore} from '@/stores/moduleSettings'
import {useToastStore} from '@/stores/toast'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()
const {can} = useAbility()
const route = useRoute('/preferences/[[tab]]')
const router = useRouter()
const {mdAndUp} = useDisplay()
const toast = useToastStore()
const moduleSettings = useModuleSettingsStore()

// One tab per module that contributes settings the user may see. Adding a module needs no change here.
const tabs = computed(() => settingsTabsFor(getEnabledModules(), can))
const slug = computed(() => (typeof route.params.tab === 'string' ? route.params.tab : ''))
// From md up the list and the panel sit side by side, so /preferences (and an unknown tab) shows the first tab in place;
// a phone shows the list first. No redirect: the route guard and the abilities settle in more than one step.
const current = computed(() => tabs.value.find(tab => tab.slug === slug.value) ?? (mdAndUp.value ? tabs.value[0] : undefined))

// On a phone the list and the panel are two screens; the list shows when no tab is open.
const showList = computed(() => mdAndUp.value || !current.value)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  ...(current.value && !mdAndUp.value
    ? [{title: t('preferences.breadcrumb'), to: '/preferences'}, {title: t(current.value.titleKey), disabled: true}]
    : [{title: t('preferences.breadcrumb'), disabled: true}]),
])

// Opening a tab on a phone swaps the screen: put focus on the panel so a screen reader announces it.
const panel = ref<HTMLElement | null>(null)
watch(current, async tab => {
  if (!tab || mdAndUp.value) return
  await nextTick()
  panel.value?.focus()
})

// Settings save by themselves, so there is no Save here. Every tab is also a command-palette action.
usePageActions(() => tabs.value.map(tab => ({
  id: `preferences.tab.${tab.slug}`,
  labelKey: tab.titleKey,
  icon: tab.icon,
  keywordsKey: tab.keywordsKey,
  run: () => router.push(`/preferences/${tab.slug}`),
})))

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

    <header class="mb-8">
      <h1 class="m-0 text-3xl leading-tight font-bold md:text-4xl">{{ t('preferences.title') }}</h1>
      <p class="m-0 mt-2 text-base text-medium-emphasis">{{ t('preferences.subtitle') }}</p>
    </header>

    <div class="grid grid-cols-1 items-start gap-8 md:grid-cols-[16rem_minmax(0,1fr)]">
      <SettingsTabList v-if="showList" :active-slug="current?.slug" :tabs="tabs" class="md:sticky md:top-24"/>

      <section v-if="current" ref="panel" :aria-label="t(current.titleKey)" class="min-w-0 outline-none focus-visible:outline-none!" tabindex="-1">
        <v-btn
            v-if="!mdAndUp"
            class="mb-4"
            prepend-icon="mdi:arrow-left"
            size="small"
            to="/preferences"
            variant="text"
        >
          {{ t('preferences.backToList') }}
        </v-btn>
        <component :is="current.panel" v-if="current.panel"/>
        <ModuleSettingsCard v-else :tab="current"/>
      </section>
    </div>
  </v-container>
</template>
