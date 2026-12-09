<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SettingsGroup from '@/components/settings/SettingsGroup.vue'
import BottomSheetSelect from '@/components/ui/BottomSheetSelect.vue'
import {useSettings} from '@/composables/useSettings'
import {TIPS_MODULE_KEY, TIPS_SETTINGS} from '@/modules/tips'

const {t} = useI18n()
const settings = useSettings(TIPS_MODULE_KEY, TIPS_SETTINGS)

const sortOptions = computed(() => [
  {title: t('tips.sort.default'), value: 'default'},
  {title: t('tips.sort.title.asc'), value: 'title-asc'},
  {title: t('tips.sort.title.desc'), value: 'title-desc'},
  {title: t('tips.sort.votes.desc'), value: 'votes-desc'},
  {title: t('tips.sort.votes.asc'), value: 'votes-asc'},
])
</script>

<template>
  <SettingsGroup :hint="t('preferences.tips.sort.hint')" :title="t('preferences.tips.sort.label')">
    <BottomSheetSelect
        v-model="settings.sortBy"
        :items="sortOptions"
        :aria-label="t('preferences.tips.sort.label')"
        hide-details
        prepend-inner-icon="mdi:sort"
        variant="outlined"
    />
  </SettingsGroup>
</template>
