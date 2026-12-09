<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {useSettings} from '@/composables/useSettings'
import {STORES_MODULE_KEY, STORES_SETTINGS} from '@/modules/stores'

const {t} = useI18n()
const settings = useSettings(STORES_MODULE_KEY, STORES_SETTINGS)

const sortOptions = computed(() => [
  {title: t('stores.sort.default'), value: 'default'},
  {title: t('stores.sort.name.asc'), value: 'name-asc'},
  {title: t('stores.sort.name.desc'), value: 'name-desc'},
  {title: t('stores.sort.votes.desc'), value: 'votes-desc'},
  {title: t('stores.sort.votes.asc'), value: 'votes-asc'},
])
</script>

<template>
  <SettingsGroup :hint="t('preferences.stores.sort.hint')" :title="t('preferences.stores.sort.label')">
    <BottomSheetSelect
        v-model="settings.sortBy"
        :items="sortOptions"
        :aria-label="t('preferences.stores.sort.label')"
        hide-details
        prepend-inner-icon="mdi:sort"
        variant="outlined"
    />
  </SettingsGroup>
</template>
