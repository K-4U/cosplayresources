<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {useFeaturedSlides} from '@/modules/featured/composables/useFeaturedSlides'
import FeaturedFrame from '@/modules/featured/components/FeaturedFrame.vue'
import FeaturedShowcaseSkeleton from '@/modules/featured/components/FeaturedShowcaseSkeleton.vue'
import FeaturedShowcase from '@/modules/featured/components/FeaturedShowcase.vue'

const {t} = useI18n()
const {slides, loading, startIndex, markFailed} = useFeaturedSlides()
</script>

<template>
  <header aria-labelledby="page-title" class="intro-banner">
    <v-container>
      <div class="intro-banner-layout">
        <div class="intro-banner-text">
          <h1 id="page-title" class="intro-heading animate-fade-in">
            {{ t('home.heroTitle') }} <span class="intro-heading-accent">{{ t('home.heroHighlight') }}</span>
          </h1>
          <p class="intro-description animate-fade-in-delay">
            {{ t('home.heroSubtitle') }}
          </p>
          <div :aria-label="t('home.primaryActions')" class="layout-cluster animate-fade-in-delay-2" role="group">
            <v-btn class="px-8" color="primary" to="/stores">
              {{ t('home.exploreStores') }}
            </v-btn>
            <v-btn class="px-8" to="/tips" variant="outlined">
              {{ t('home.getTips') }}
            </v-btn>
          </div>
        </div>
        <div class="intro-banner-showcase animate-fade-in-delay-2">
          <FeaturedShowcase
              v-if="slides.length"
              :initial-index="startIndex"
              :slides="slides"
              @image-error="markFailed"
          />
          <!-- While loading: a same-size placeholder (no layout shift). On error or without entries: today's empty dashed frame (purely decorative). -->
          <FeaturedShowcaseSkeleton v-else-if="loading"/>
          <FeaturedFrame v-else aria-hidden="true" class="intro-banner-fallback" data-testid="featured-fallback"/>
        </div>
      </div>
    </v-container>
  </header>
</template>

<style scoped>
.intro-banner {
  border-bottom: 2px dashed var(--color-border-strong);
  padding-block: var(--space-6);
}

.intro-banner-layout {
  display: grid;
  grid-template-columns: 3fr 2fr;
  align-items: center;
  gap: var(--space-5);
}

@media (max-width: 960px) {
  .intro-banner-layout {
    grid-template-columns: 1fr;
  }
}

.intro-banner-showcase {
  min-width: 0;
}

@media (max-width: 959px) {
  .intro-banner-fallback {
    max-width: 32rem;
    margin-inline: auto;
  }
}

.intro-heading {
  font-family: var(--font-display);
  font-size: clamp(2.5rem, 5vw, 3.75rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: var(--color-ink);
  margin-bottom: var(--space-3);
}

.intro-heading-accent {
  color: var(--color-accent);
  font-style: italic;
}

.intro-description {
  font-size: 1.125rem;
  color: var(--color-ink-muted);
  max-width: 42ch;
  margin-bottom: var(--space-4);
}

@media (prefers-reduced-motion: no-preference) {
  .animate-fade-in {
    animation: fadeIn 0.8s ease-out forwards;
  }

  .animate-fade-in-delay {
    opacity: 0;
    animation: fadeIn 0.8s ease-out 0.2s forwards;
  }

  .animate-fade-in-delay-2 {
    opacity: 0;
    animation: fadeIn 0.8s ease-out 0.4s forwards;
  }
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
