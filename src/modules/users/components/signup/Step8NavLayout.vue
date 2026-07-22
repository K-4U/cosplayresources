<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import SelectableOptionCard from '@/components/ui/SelectableOptionCard.vue'
import type {NavLayout} from '@/stores/settings'

defineProps<{
  navLayout: NavLayout
}>()

const emit = defineEmits<{
  'update:navLayout': [value: NavLayout]
}>()

const {t} = useI18n()

const options = computed(() => [
  {value: 'rail' as const, title: t('preferences.navLayoutRail'), icon: 'mdi:dock-left', subtitle: t('preferences.navLayoutRailHint')},
  {value: 'topnav' as const, title: t('preferences.navLayoutTopnav'), icon: 'mdi:dock-top', subtitle: t('preferences.navLayoutTopnavHint')},
])
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:view-dashboard-variant-outline" size="56"/>
      <div class="text-headline-small font-weight-bold">{{ t('auth.signup.step8Title') }}</div>
      <div class="text-body-medium text-medium-emphasis mt-1">{{ t('auth.signup.step8Subtitle') }}</div>
    </div>

    <v-row :aria-label="t('preferences.navLayout')" role="radiogroup">
      <v-col v-for="opt in options" :key="opt.value" cols="12" sm="6">
        <SelectableOptionCard
            :icon="opt.icon"
            :selected="navLayout === opt.value"
            :subtitle="opt.subtitle"
            :title="opt.title"
            @select="emit('update:navLayout', opt.value)"
        />
      </v-col>
    </v-row>

    <div class="text-body-small text-medium-emphasis mt-4 text-center">
      {{ t('auth.signup.changeLaterHint') }}
    </div>
  </div>
</template>
