<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {isModuleEnabled} from '@/modules'
import {useFeaturedSlides} from '@/modules/featured/composables/useFeaturedSlides'
import FeaturedShowcaseSkeleton from '@/modules/featured/components/FeaturedShowcaseSkeleton.vue'
import FeaturedShowcase from '@/modules/featured/components/FeaturedShowcase.vue'
import {heroHeadline} from '@/components/home/heroHeadline'
import HomeSearch from '@/components/home/HomeSearch.vue'

const {t} = useI18n()
const {slides, loading, startIndex, markFailed} = useFeaturedSlides()

// No photos (or none that load): the text takes the full width instead of sitting next to an empty frame.
const showPhotos = computed(() => isModuleEnabled('Featured') && (loading.value || slides.value.length > 0))

// Fade-up entrance, expressed as transitions from @starting-style (`starting:`); the delays stagger the three blocks.
const fadeInClass = 'transition-[opacity,translate] duration-800 ease-[ease-out] starting:opacity-0 starting:translate-y-5 motion-reduce:transition-none'
const fadeInDelayClass = 'transition-[opacity,translate] duration-800 delay-200 ease-[ease-out] starting:opacity-0 starting:translate-y-5 motion-reduce:transition-none'
const fadeInDelay2Class = 'transition-[opacity,translate] duration-800 delay-400 ease-[ease-out] starting:opacity-0 starting:translate-y-5 motion-reduce:transition-none'
</script>

<template>
  <header aria-labelledby="page-title" class="border-b-2 border-dashed border-line-strong py-10 md:py-16">
    <v-container>
      <div :class="{'md:grid-cols-[3fr_2fr]': showPhotos}" class="grid grid-cols-1 items-center gap-10">
        <div>
          <h1
              id="page-title"
              :class="fadeInClass"
              class="font-heading text-[length:clamp(2.5rem,5vw,3.75rem)] font-semibold leading-[1.05] tracking-[-0.01em] text-on-surface mb-4"
          >
            {{ t(`home.hero.headlines.${heroHeadline}.title`) }} <span class="text-primary italic">{{ t(`home.hero.headlines.${heroHeadline}.highlight`) }}</span>
          </h1>
          <p :class="fadeInDelayClass" class="text-[1.125rem] text-medium-emphasis max-w-[48ch] mb-6">
            {{ t('home.hero.subtitle') }}
          </p>
          <HomeSearch :class="fadeInDelay2Class" class="mb-4"/>
          <div
              :aria-label="t('home.primaryActions')"
              :class="fadeInDelay2Class"
              class="flex flex-wrap items-center gap-2"
              role="group"
          >
            <v-btn v-if="isModuleEnabled('Store')" prepend-icon="mdi:store-outline" color="primary" to="/stores">
              {{ t('home.exploreStores') }}
            </v-btn>
            <v-btn v-if="isModuleEnabled('Tip')" prepend-icon="mdi:lightbulb-on-outline" to="/tips">
              {{ t('home.getTips') }}
            </v-btn>
          </div>
        </div>
        <div v-if="showPhotos" :class="fadeInDelay2Class" class="intro-banner-showcase min-w-0">
          <!-- While loading: a same-size placeholder (no layout shift). -->
          <FeaturedShowcaseSkeleton v-if="loading"/>
          <FeaturedShowcase v-else :initial-index="startIndex" :slides="slides" @image-error="markFailed"/>
        </div>
      </div>
    </v-container>
  </header>
</template>
