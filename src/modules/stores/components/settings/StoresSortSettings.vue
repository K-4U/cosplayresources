<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {useSettings} from '@/composables/useSettings'
import {STORES_MODULE_KEY, STORES_SETTINGS} from '@/modules/stores/settings'

const {t} = useI18n()
const settings = useSettings(STORES_MODULE_KEY, STORES_SETTINGS)

const sortOptions = computed(() => [
  {title: t('stores.sortDefault'), value: 'default'},
  {title: t('stores.sortNameAsc'), value: 'name-asc'},
  {title: t('stores.sortNameDesc'), value: 'name-desc'},
  {title: t('stores.sortVotesDesc'), value: 'votes-desc'},
  {title: t('stores.sortVotesAsc'), value: 'votes-asc'},
])
</script>

<template>
  <SettingsGroup :hint="t('preferences.storesSortHint')" :title="t('preferences.storesSort')">
    <BottomSheetSelect
        v-model="settings.sortBy"
        :items="sortOptions"
        :aria-label="t('preferences.storesSort')"
        hide-details
        prepend-inner-icon="mdi:sort"
        variant="outlined"
    />
  </SettingsGroup>
</template>
