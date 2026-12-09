<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import {useSettings} from '@/composables/useSettings'
import type {DefaultPage} from '@/modules/users'
import {USERS_MODULE_KEY, USERS_SETTINGS} from '@/modules/users'
import {isModuleEnabled} from '@/modules'

const {t} = useI18n()
const settings = useSettings(USERS_MODULE_KEY, USERS_SETTINGS)

const defaultPageOptions = computed(() => ([
  {value: 'home', title: t('common.home'), icon: 'mdi:home'},
  {value: 'stores', title: t('common.stores'), icon: 'mdi:store-outline'},
  {value: 'tips', title: t('common.tips'), icon: 'mdi:lightbulb'},
] satisfies Array<{value: DefaultPage; title: string; icon: string}>)
  .filter(option => option.value === 'home' || isModuleEnabled(option.value === 'stores' ? 'Store' : 'Tip')))
</script>

<template>
  <SettingsGroup :hint="t('preferences.default.page.hint')" :title="t('preferences.default.page.label')">
    <v-row :aria-label="t('preferences.default.page.label')" role="radiogroup">
      <v-col v-for="opt in defaultPageOptions" :key="opt.value" cols="12" sm="4">
        <SelectableOptionCard
            :icon="opt.icon"
            :selected="settings.defaultPage === opt.value"
            :title="opt.title"
            @select="settings.defaultPage = opt.value"
        />
      </v-col>
    </v-row>
  </SettingsGroup>
</template>
