<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips/settings'

const {t} = useI18n()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)

const sortOptions = computed(() => [
  {title: t('tips.sortDefault'), value: 'default'},
  {title: t('tips.sortTitleAsc'), value: 'title-asc'},
  {title: t('tips.sortTitleDesc'), value: 'title-desc'},
  {title: t('tips.sortVotesDesc'), value: 'votes-desc'},
  {title: t('tips.sortVotesAsc'), value: 'votes-asc'},
])
</script>

<template>
  <SettingsGroup :hint="t('preferences.tipsSortHint')" :title="t('preferences.tipsSort')">
    <BottomSheetSelect
        v-model="settings.sortBy"
        :items="sortOptions"
        :aria-label="t('preferences.tipsSort')"
        hide-details
        prepend-inner-icon="mdi:sort"
        variant="outlined"
    />
  </SettingsGroup>
</template>
