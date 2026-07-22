<script lang="ts" setup>
definePage({meta: {requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import LanguageSelect from '@/components/ui/LanguageSelect.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import SectionCard from '@/components/layout/SectionCard.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import ViewModeToggle from '@/components/ui/ViewModeToggle.vue'
import {type AppLanguage, useSettingsStore} from '@/stores/settings'
import {useToastStore} from '@/stores/toast'

const {t} = useI18n()
const settings = useSettingsStore()
const toast = useToastStore()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('settings.breadcrumb'), disabled: true},
])

const defaultPageOptions = computed(() => [
  {value: 'home', title: t('common.home'), icon: 'mdi:home'},
  {value: 'stores', title: t('common.stores'), icon: 'mdi:store-outline'},
  {value: 'tips', title: t('common.tips'), icon: 'mdi:lightbulb'},
])

const themeModeOptions = computed(() => [
  {value: 'auto', title: t('settings.themeAuto'), icon: 'mdi:theme-light-dark', subtitle: t('settings.themeAutoHint')},
  {value: 'light', title: t('settings.themeLight'), icon: 'mdi:white-balance-sunny', subtitle: ''},
  {value: 'dark', title: t('settings.themeDark'), icon: 'mdi:moon-waning-crescent', subtitle: ''},
])

const navLayoutOptions = computed(() => [
  {value: 'rail', title: t('settings.navLayoutRail'), icon: 'mdi:dock-left', subtitle: t('settings.navLayoutRailHint')},
  {value: 'topnav', title: t('settings.navLayoutTopnav'), icon: 'mdi:dock-top', subtitle: t('settings.navLayoutTopnavHint')},
])

const viewPrefOptions = computed(() => [
  {key: 'tipsViewMode' as const, label: t('common.tips'), icon: 'mdi:lightbulb'},
  {key: 'storesViewMode' as const, label: t('common.stores'), icon: 'mdi:store-outline'},
])

function setTheme(value: string) {
  settings.themeMode = value as any
  settings.sessionThemeOverride = null
  toast.success(t('settings.saved'))
}

function setLanguage(value: AppLanguage) {
  settings.language = value
  toast.success(t('settings.saved'))
}

function setNavLayout(value: string) {
  settings.navLayout = value as any
  toast.success(t('settings.saved'))
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" lg="6" md="8">
        <h1 class="text-headline-medium font-weight-black mb-6">{{ t('settings.title') }}</h1>

        <div class="mb-6">
          <SectionCard :title="t('settings.language')" icon="mdi:translate">
            <div class="text-title-small text-medium-emphasis mb-4">{{ t('settings.languageHint') }}</div>
            <LanguageSelect
                :hint="t('language.selectHint')"
                :model-value="settings.language"
                @update:model-value="setLanguage"
            />
          </SectionCard>
        </div>

        <!-- Appearance -->
        <div class="mb-6">
          <SectionCard :title="t('settings.appearance')" icon="mdi:palette">
            <div class="text-title-small text-medium-emphasis mb-4">{{ t('settings.themeLabel') }}</div>
            <v-row :aria-label="t('settings.themeLabel')" role="radiogroup">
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

        <!-- Default Page -->
        <div class="mb-6">
          <SectionCard :title="t('settings.defaultPage')" icon="mdi:home-circle">
            <div class="text-title-small text-medium-emphasis mb-4">{{ t('settings.defaultPageHint') }}</div>
            <v-row :aria-label="t('settings.defaultPage')" role="radiogroup">
              <v-col v-for="opt in defaultPageOptions" :key="opt.value" cols="12" sm="4">
                <SelectableOptionCard
                    :icon="opt.icon"
                    :selected="settings.defaultPage === opt.value"
                    :title="opt.title"
                    @select="settings.defaultPage = opt.value as any; toast.success(t('settings.saved'))"
                />
              </v-col>
            </v-row>
          </SectionCard>
        </div>

        <!-- Navigation Layout -->
        <div class="mb-6">
          <SectionCard :title="t('settings.navLayout')" icon="mdi:view-dashboard-variant-outline">
            <div class="text-title-small text-medium-emphasis mb-4">{{ t('settings.navLayoutHint') }}</div>
            <v-row :aria-label="t('settings.navLayout')" role="radiogroup">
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

        <!-- View Preferences -->
        <SectionCard :title="t('settings.viewPreferences')" icon="mdi:view-dashboard">
          <div class="d-flex flex-column ga-3">
            <div
                v-for="opt in viewPrefOptions"
                :key="opt.key"
                class="d-flex align-center justify-space-between pa-4 rounded-xl"
                style="border: 1px solid rgba(128,128,128,0.2);"
            >
              <div class="d-flex align-center ga-3">
                <v-icon :icon="opt.icon" color="primary" size="22"/>
                <div>
                  <div class="font-weight-medium text-body-medium">{{ opt.label }}</div>
                  <div class="text-body-small text-medium-emphasis">{{ t('settings.viewModeHint') }}</div>
                </div>
              </div>
              <ViewModeToggle
                  :model-value="settings[opt.key]"
                  @update:model-value="settings[opt.key] = $event as any; toast.success(t('settings.saved'))"
              />
            </div>
          </div>
        </SectionCard>

        <!-- Tips & Tricks -->
        <div class="mt-6">
          <SectionCard :title="t('settings.tipCreation')" icon="mdi:lightbulb-on-outline">
            <div
                class="d-flex align-center justify-space-between pa-4 rounded-xl"
                style="border: 1px solid rgba(128,128,128,0.2);"
            >
              <div class="d-flex align-center ga-3">
                <v-icon color="primary" icon="mdi:wizard-hat" size="22"/>
                <div>
                  <div class="font-weight-medium text-body-medium">{{ t('settings.tipWizardLabel') }}</div>
                  <div class="text-body-small text-medium-emphasis">{{ t('settings.tipWizardHint') }}</div>
                </div>
              </div>
              <v-switch
                  :aria-label="t('settings.tipWizardLabel')"
                  :model-value="!settings.tipWizardDisabled"
                  color="primary"
                  density="compact"
                  hide-details
                  @update:model-value="settings.tipWizardDisabled = !$event; toast.success(t('settings.saved'))"
              />
            </div>
          </SectionCard>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>
