<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useSettingsStore} from '../stores/settings'
import {useToastStore} from '../stores/toast'
import AppBreadcrumbs from '../components/AppBreadcrumbs.vue'

const {t} = useI18n()
const settings = useSettingsStore()
const toast = useToastStore()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('settings.breadcrumb'), disabled: true},
]

const defaultPageOptions = [
  {value: 'home', title: t('common.home'), icon: 'mdi-home'},
  {value: 'stores', title: t('common.stores'), icon: 'mdi-web'},
  {value: 'tips', title: t('common.tips'), icon: 'mdi-lightbulb'},
]

const themeModeOptions = [
  {value: 'auto', title: t('settings.themeAuto'), icon: 'mdi-theme-light-dark', subtitle: t('settings.themeAutoHint')},
  {value: 'light', title: t('settings.themeLight'), icon: 'mdi-white-balance-sunny', subtitle: ''},
  {value: 'dark', title: t('settings.themeDark'), icon: 'mdi-moon-waning-crescent', subtitle: ''},
]

function setTheme(value: string) {
  settings.themeMode = value as any
  // Clear any session-level override so the new persistent choice takes effect immediately
  settings.sessionThemeOverride = null
  toast.success(t('settings.saved'))
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row justify="center">
      <v-col cols="12" lg="6" md="8">
        <h1 class="text-h4 font-weight-black mb-6">{{ t('settings.title') }}</h1>

        <!-- Appearance -->
        <v-card class="glass-card mb-6" elevation="0">
          <v-card-title class="pa-6 pb-2 text-h6 d-flex align-center gap-2">
            <v-icon color="primary">mdi-palette</v-icon>
            {{ t('settings.appearance') }}
          </v-card-title>
          <v-card-text class="pa-6 pt-4">
            <div class="text-subtitle-2 text-medium-emphasis mb-3">{{ t('settings.themeLabel') }}</div>
            <v-row>
              <v-col
                  v-for="opt in themeModeOptions"
                  :key="opt.value"
                  cols="12" sm="4"
              >
                <v-card
                    :class="['glass-card theme-option', settings.themeMode === opt.value ? 'theme-option--active' : '']"
                    elevation="0"
                    style="cursor: pointer;"
                    @click="setTheme(opt.value)"
                >
                  <v-card-text class="pa-4 text-center">
                    <v-icon :color="settings.themeMode === opt.value ? 'primary' : 'medium-emphasis'" class="mb-2"
                            size="32">
                      {{ opt.icon }}
                    </v-icon>
                    <div class="font-weight-bold text-body-2">{{ opt.title }}</div>
                    <div v-if="opt.subtitle" class="text-caption text-medium-emphasis mt-1">{{ opt.subtitle }}</div>
                  </v-card-text>
                </v-card>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <!-- Default Page -->
        <v-card class="glass-card mb-6" elevation="0">
          <v-card-title class="pa-6 pb-2 text-h6 d-flex align-center gap-2">
            <v-icon color="primary">mdi-home-circle</v-icon>
            {{ t('settings.defaultPage') }}
          </v-card-title>
          <v-card-text class="pa-6 pt-4">
            <div class="text-subtitle-2 text-medium-emphasis mb-3">{{ t('settings.defaultPageHint') }}</div>
            <v-row>
              <v-col
                  v-for="opt in defaultPageOptions"
                  :key="opt.value"
                  cols="12" sm="4"
              >
                <v-card
                    :class="['glass-card theme-option', settings.defaultPage === opt.value ? 'theme-option--active' : '']"
                    elevation="0"
                    style="cursor: pointer;"
                    @click="settings.defaultPage = opt.value as any; toast.success(t('settings.saved'))"
                >
                  <v-card-text class="pa-4 text-center">
                    <v-icon :color="settings.defaultPage === opt.value ? 'primary' : 'medium-emphasis'" class="mb-2"
                            size="28">
                      {{ opt.icon }}
                    </v-icon>
                    <div class="font-weight-bold text-body-2">{{ opt.title }}</div>
                  </v-card-text>
                </v-card>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <!-- View Preferences -->
        <v-card class="glass-card" elevation="0">
          <v-card-title class="pa-6 pb-2 text-h6 d-flex align-center gap-2">
            <v-icon color="primary">mdi-view-dashboard</v-icon>
            {{ t('settings.viewPreferences') }}
          </v-card-title>
          <v-list class="bg-transparent pa-4">
            <v-list-item class="mb-2" rounded="lg">
              <template #prepend>
                <v-icon class="mr-3" color="medium-emphasis">mdi-lightbulb</v-icon>
              </template>
              <v-list-item-title class="font-weight-medium">{{ t('common.tips') }}</v-list-item-title>
              <v-list-item-subtitle>{{ t('settings.viewModeHint') }}</v-list-item-subtitle>
              <template #append>
                <v-btn-toggle
                    v-model="settings.tipsViewMode"
                    color="primary"
                    density="compact"
                    mandatory
                    rounded="lg"
                    @update:model-value="toast.success(t('settings.saved'))"
                >
                  <v-btn icon="mdi-view-grid" size="small" value="grid"></v-btn>
                  <v-btn icon="mdi-view-list" size="small" value="list"></v-btn>
                </v-btn-toggle>
              </template>
            </v-list-item>

            <v-list-item rounded="lg">
              <template #prepend>
                <v-icon class="mr-3" color="medium-emphasis">mdi-web</v-icon>
              </template>
              <v-list-item-title class="font-weight-medium">{{ t('common.stores') }}</v-list-item-title>
              <v-list-item-subtitle>{{ t('settings.viewModeHint') }}</v-list-item-subtitle>
              <template #append>
                <v-btn-toggle
                    v-model="settings.storesViewMode"
                    color="primary"
                    density="compact"
                    mandatory
                    rounded="lg"
                    @update:model-value="toast.success(t('settings.saved'))"
                >
                  <v-btn icon="mdi-view-grid" size="small" value="grid"></v-btn>
                  <v-btn icon="mdi-view-list" size="small" value="list"></v-btn>
                </v-btn-toggle>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.theme-option {
  border: 2px solid transparent !important;
  transition: border-color 0.2s ease, transform 0.15s ease;
}

.theme-option:hover {
  transform: translateY(-2px);
}

.theme-option--active {
  border-color: rgb(var(--v-theme-primary)) !important;
}
</style>
