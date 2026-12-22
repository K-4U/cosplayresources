<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {isModuleEnabled} from '@/modules'
import {useFeaturedSlides} from '@/modules/featured/composables/useFeaturedSlides'
import FeaturedShowcaseSkeleton from '@/modules/featured/components/FeaturedShowcaseSkeleton.vue'
import DashboardSearch from '@/components/home/DashboardSearch.vue'
import DashboardQuickActions from '@/components/home/DashboardQuickActions.vue'
import FeaturedShowcase from '@/modules/featured/components/FeaturedShowcase.vue'

const {t} = useI18n()
const {slides, loading, startIndex, markFailed} = useFeaturedSlides()

// The two-column grid stays in place while the entries load; it collapses only once the fetch resolved with nothing to show.
const showColumn = computed(() => isModuleEnabled('Featured') && (loading.value || slides.value.length > 0))
</script>

<template>
  <header class="border-b-2 border-dashed border-line-strong py-8">
    <v-container class="dashboard-intro py-0!">
    <v-row align="center">
      <v-col :lg="showColumn ? 7 : 12" cols="12">
        <h1 class="text-[28px] leading-9 font-heading font-black mb-2">{{ t('home.dashboard.title') }}</h1>
        <p class="text-medium-emphasis">{{ t('home.dashboard.subtitle') }}</p>
        <DashboardSearch/>
        <DashboardQuickActions/>
      </v-col>
      <!-- Loading: placeholder. Resolved without entries (or failed): the column is not rendered at all (no empty box). -->
      <v-col v-if="showColumn" class="dashboard-intro__showcase min-w-0" cols="12" lg="5">
        <FeaturedShowcaseSkeleton v-if="loading"/>
        <FeaturedShowcase v-else :initial-index="startIndex" :slides="slides" @image-error="markFailed"/>
      </v-col>
    </v-row>
    </v-container>
  </header>
</template>
