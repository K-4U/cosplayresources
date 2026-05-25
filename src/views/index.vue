<script setup lang="ts">
import {useI18n} from 'vue-i18n'

const {t} = useI18n()
</script>

<template>
  <div class="min-h-screen relative">
    <v-container fluid class="pa-0 relative z-10">
      <div class="hero-content py-16 px-4 text-center">
        <v-container>
          <v-chip color="primary" variant="tonal" class="mb-6 animate-fade-in" size="small">
            {{ t('home.tagline') }}
          </v-chip>
          <h1 class="text-h2 font-weight-black mb-4 animate-fade-in tracking-tight">
            {{ t('home.heroTitle') }} <span class="text-primary">{{ t('home.heroHighlight') }}</span>
          </h1>
          <p class="text-h6 text-medium-emphasis mb-8 mx-auto animate-fade-in-delay" style="max-width: 600px;">
            {{ t('home.heroSubtitle') }}
          </p>
          <div class="d-flex justify-center flex-wrap gap-4 animate-fade-in-delay-2">
            <v-btn class="text-none font-weight-bold mb-2 px-8" color="primary" elevation="8" rounded="xl" size="large"
                   to="/stores">
              {{ t('home.exploreStores') }}
            </v-btn>
            <v-btn variant="outlined" size="large" to="/tips" class="text-none font-weight-bold ml-sm-4 mb-2 px-8" rounded="xl">
              {{ t('home.getTips') }}
            </v-btn>
          </div>
        </v-container>
      </div>
    </v-container>

    <v-container class="py-16 relative z-10">
      <v-row>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6">
              <v-icon color="primary" size="36">mdi-web</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureStoresTitle') }}</h2>
            <p class="text-medium-emphasis mb-4">{{ t('home.featureStoresDesc') }}</p>
            <v-spacer></v-spacer>
            <v-btn append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold" color="primary" to="/stores"
                   variant="text">
              {{ t('home.featureStoresCta') }}
            </v-btn>
          </v-card>
        </v-col>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6 secondary">
              <v-icon color="secondary" size="36">mdi-lightbulb</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureTipsTitle') }}</h2>
            <p class="text-medium-emphasis mb-4">{{ t('home.featureTipsDesc') }}</p>
            <v-spacer></v-spacer>
            <v-btn append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold" color="secondary" to="/tips"
                   variant="text">
              {{ t('home.featureTipsCta') }}
            </v-btn>
          </v-card>
        </v-col>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6 success">
              <v-icon color="success" size="36">mdi-account-group</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureCommunityTitle') }}</h2>
            <p class="text-medium-emphasis mb-4">{{ t('home.featureCommunityDesc') }}</p>
            <v-spacer></v-spacer>
            <v-btn variant="text" color="success" append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold">
              {{ t('home.featureCommunityCta') }}
            </v-btn>
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>

<style scoped>
.hero-content {
  position: relative;
}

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

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.feature-icon-wrapper {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.feature-icon-wrapper.secondary {
  background: rgba(var(--v-theme-secondary), 0.1);
  border: 1px solid rgba(var(--v-theme-secondary), 0.2);
}

.feature-icon-wrapper.success {
  background: rgba(var(--v-theme-success), 0.1);
  border: 1px solid rgba(var(--v-theme-success), 0.2);
}
</style>
