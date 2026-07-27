<script lang="ts" setup>
definePage({meta: {requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import LanguageSelect from '@/components/ui/LanguageSelect.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import SectionCard from '@/components/layout/SectionCard.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import ViewModeToggle from '@/components/ui/ViewModeToggle.vue'
import LinkedAccountsSection from '@/modules/users/components/preferences/LinkedAccountsSection.vue'
import {type AppLanguage, useSettingsStore} from '@/stores/settings'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const settings = useSettingsStore()
const toast = useToastStore()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('preferences.breadcrumb'), disabled: true},
])

const defaultPageOptions = computed(() => [
  {value: 'home', title: t('common.home'), icon: 'mdi:home'},
  {value: 'stores', title: t('common.stores'), icon: 'mdi:store-outline'},
  {value: 'tips', title: t('common.tips'), icon: 'mdi:lightbulb'},
])

const themeModeOptions = computed(() => [
  {value: 'auto', title: t('preferences.themeAuto'), icon: 'mdi:theme-light-dark', subtitle: t('preferences.themeAutoHint')},
  {value: 'light', title: t('preferences.themeLight'), icon: 'mdi:white-balance-sunny', subtitle: ''},
  {value: 'dark', title: t('preferences.themeDark'), icon: 'mdi:moon-waning-crescent', subtitle: ''},
])

const navLayoutOptions = computed(() => [
  {value: 'rail', title: t('preferences.navLayoutRail'), icon: 'mdi:dock-left', subtitle: t('preferences.navLayoutRailHint')},
  {value: 'topnav', title: t('preferences.navLayoutTopnav'), icon: 'mdi:dock-top', subtitle: t('preferences.navLayoutTopnavHint')},
])

const viewPrefOptions = computed(() => [
  {
    key: 'tipsViewMode' as const,
    sortKey: 'tipsSortBy' as const,
    label: t('common.tips'),
    icon: 'mdi:lightbulb',
    sortOptions: [
      {title: t('tips.sortDefault'), value: 'default'},
      {title: t('tips.sortTitleAsc'), value: 'title-asc'},
      {title: t('tips.sortTitleDesc'), value: 'title-desc'},
      {title: t('tips.sortVotesDesc'), value: 'votes-desc'},
      {title: t('tips.sortVotesAsc'), value: 'votes-asc'},
    ],
  },
  {
    key: 'storesViewMode' as const,
    sortKey: 'storesSortBy' as const,
    label: t('common.stores'),
    icon: 'mdi:store-outline',
    sortOptions: [
      {title: t('stores.sortDefault'), value: 'default'},
      {title: t('stores.sortNameAsc'), value: 'name-asc'},
      {title: t('stores.sortNameDesc'), value: 'name-desc'},
      {title: t('stores.sortVotesDesc'), value: 'votes-desc'},
      {title: t('stores.sortVotesAsc'), value: 'votes-asc'},
    ],
  },
])

function setTheme(value: string) {
  settings.themeMode = value as any
  settings.sessionThemeOverride = null
  toast.success(t('preferences.saved'))
}

function setLanguage(value: AppLanguage) {
  settings.language = value
  toast.success(t('preferences.saved'))
}

function setNavLayout(value: string) {
  settings.navLayout = value as any
  toast.success(t('preferences.saved'))
}
</script>

<template>
  <v-container fluid>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" style="max-width: 1400px">
        <h1 class="text-headline-medium font-weight-black mb-6">{{ t('preferences.title') }}</h1>

        <v-row>
          <!-- Left column -->
          <v-col cols="12" md="6">
            <div class="mb-6">
              <SectionCard :title="t('preferences.language')" icon="mdi:translate">
                <div class="text-title-small text-medium-emphasis mb-4">{{ t('preferences.languageHint') }}</div>
                <LanguageSelect
                    :hint="t('language.selectHint')"
                    :model-value="settings.language"
                    @update:model-value="setLanguage"
                />
              </SectionCard>
            </div>

            <!-- Appearance -->
            <div class="mb-6">
              <SectionCard :title="t('preferences.appearance')" icon="mdi:palette">
                <div class="text-title-small text-medium-emphasis mb-4">{{ t('preferences.themeLabel') }}</div>
                <v-row :aria-label="t('preferences.themeLabel')" role="radiogroup">
                  <v-col v-for="opt in themeModeOptions" :key="opt.value" cols="12" sm="4">
                    <SelectableOptionCard
                        :icon="opt.icon"
                        :selected="settings.themeMode === opt.value"
                        :subtitle="opt.subtitle || undefined"
                        :title="opt.title"
                        @select="setTheme(opt.value)"
                    />
                  </v-col>
                </v-row>
              </SectionCard>
            </div>

            <!-- View Preferences -->
            <SectionCard :title="t('preferences.viewPreferences')" icon="mdi:view-dashboard">
              <div class="d-flex flex-column ga-3">
                <div
                    v-for="opt in viewPrefOptions"
                    :key="opt.key"
                    class="pa-4 rounded-xl"
                    style="border: 1px solid rgba(128,128,128,0.2);"
                >
                  <div class="d-flex align-center ga-3 mb-3">
                    <v-icon :icon="opt.icon" color="primary" size="22"/>
                    <div>
                      <div class="font-weight-medium text-body-medium">{{ opt.label }}</div>
                      <div class="text-body-small text-medium-emphasis">{{ t('preferences.viewModeHint') }}</div>
                    </div>
                  </div>
                  <div class="d-flex align-center flex-wrap ga-3">
                    <v-select
                        :aria-label="t('preferences.sortOrderLabel')"
                        :items="opt.sortOptions"
                        :model-value="settings[opt.sortKey]"
                        density="compact"
                        hide-details
                        style="max-width: 200px"
                        variant="outlined"
                        @update:model-value="settings[opt.sortKey] = $event as any; toast.success(t('preferences.saved'))"
                    />
                    <v-spacer/>
                    <ViewModeToggle
                        :model-value="settings[opt.key]"
                        @update:model-value="settings[opt.key] = $event as any; toast.success(t('preferences.saved'))"
                    />
                  </div>
                </div>
              </div>
            </SectionCard>
          </v-col>

          <!-- Right column -->
          <v-col cols="12" md="6">
            <!-- Default Page -->
            <div class="mb-6">
              <SectionCard :title="t('preferences.defaultPage')" icon="mdi:home-circle">
                <div class="text-title-small text-medium-emphasis mb-4">{{ t('preferences.defaultPageHint') }}</div>
                <v-row :aria-label="t('preferences.defaultPage')" role="radiogroup">
                  <v-col v-for="opt in defaultPageOptions" :key="opt.value" cols="12" sm="4">
                    <SelectableOptionCard
                        :icon="opt.icon"
                        :selected="settings.defaultPage === opt.value"
                        :title="opt.title"
                        @select="settings.defaultPage = opt.value as any; toast.success(t('preferences.saved'))"
                    />
                  </v-col>
                </v-row>
              </SectionCard>
            </div>

            <!-- Navigation Layout -->
            <div class="mb-6">
              <SectionCard :title="t('preferences.navLayout')" icon="mdi:view-dashboard-variant-outline">
                <div class="text-title-small text-medium-emphasis mb-4">{{ t('preferences.navLayoutHint') }}</div>
                <v-row :aria-label="t('preferences.navLayout')" role="radiogroup">
                  <v-col v-for="opt in navLayoutOptions" :key="opt.value" cols="12" sm="6">
                    <SelectableOptionCard
                        :icon="opt.icon"
                        :selected="settings.navLayout === opt.value"
                        :subtitle="opt.subtitle"
                        :title="opt.title"
                        @select="setNavLayout(opt.value)"
                    />
                  </v-col>
                </v-row>
              </SectionCard>
            </div>

            <div class="mb-6">
              <LinkedAccountsSection/>
            </div>

            <!-- Tips & Tricks -->
            <SectionCard :title="t('preferences.tipCreation')" icon="mdi:lightbulb-on-outline">
              <div
                  class="d-flex align-center justify-space-between pa-4 rounded-xl"
                  style="border: 1px solid rgba(128,128,128,0.2);"
              >
                <div class="d-flex align-center ga-3">
                  <v-icon color="primary" icon="mdi:wizard-hat" size="22"/>
                  <div>
                    <div class="font-weight-medium text-body-medium">{{ t('preferences.tipWizardLabel') }}</div>
                    <div class="text-body-small text-medium-emphasis">{{ t('preferences.tipWizardHint') }}</div>
                  </div>
                </div>
                <v-switch
                    :aria-label="t('preferences.tipWizardLabel')"
                    :model-value="!settings.tipWizardDisabled"
                    color="primary"
                    density="compact"
                    hide-details
                    @update:model-value="settings.tipWizardDisabled = !$event; toast.success(t('preferences.saved'))"
                />
              </div>
            </SectionCard>
          </v-col>
        </v-row>
      </v-col>
    </v-row>
  </v-container>
</template>
