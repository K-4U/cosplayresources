<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import {useSettings} from '@/composables/useSettings'
import type {NavLayout} from '@/modules/users/settings'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users/settings'

const {t} = useI18n()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)

const navLayoutOptions = computed<Array<{value: NavLayout; title: string; icon: string; subtitle: string}>>(() => [
  {value: 'rail', title: t('preferences.navLayoutRail'), icon: 'mdi:dock-left', subtitle: t('preferences.navLayoutRailHint')},
  {value: 'topnav', title: t('preferences.navLayoutTopnav'), icon: 'mdi:dock-top', subtitle: t('preferences.navLayoutTopnavHint')},
])
</script>

<template>
  <SettingsGroup :hint="t('preferences.navLayoutHint')" :title="t('preferences.navLayout')">
    <v-row :aria-label="t('preferences.navLayout')" role="radiogroup">
      <v-col v-for="opt in navLayoutOptions" :key="opt.value" cols="12" sm="6">
        <SelectableOptionCard
            :icon="opt.icon"
            :selected="settings.navLayout === opt.value"
            :subtitle="opt.subtitle"
            :title="opt.title"
            @select="settings.navLayout = opt.value"
        />
      </v-col>
    </v-row>
  </SettingsGroup>
</template>
