<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {MODULES} from '@/modules'
import {useAuth} from '@/modules/users/composables/useAuth'

const {t} = useI18n()
const {user} = useAuth()
const {can} = useAbility<AppAbility>()

const dashboardModules = computed(() =>
    MODULES.filter(
        (m): m is typeof MODULES[number] & { frontPageComponent: NonNullable<AppModule['frontPageComponent']> } =>
            'frontPageComponent' in m && !!m.frontPageComponent && can('read', m.key as Subject),
    ),
)

const guestModules = computed(() =>
    MODULES.filter(
        (m): m is typeof MODULES[number] & {
          guestFrontPageComponent: NonNullable<AppModule['guestFrontPageComponent']>
        } =>
            'guestFrontPageComponent' in m && !!m.guestFrontPageComponent,
    ),
)
</script>

<template>
  <!-- ── LOGGED-IN DASHBOARD ─────────────────────────────────────── -->
  <template v-if="user">
    <v-container class="py-8">
      <h1 class="text-h4 font-weight-black mb-2">{{ t('home.dashboard.title') }}</h1>
      <p class="text-medium-emphasis mb-6">{{ t('home.dashboard.subtitle') }}</p>
      <v-row>
        <component :is="m.frontPageComponent" v-for="m in dashboardModules" :key="m.key"/>
      </v-row>
    </v-container>
  </template>

  <!-- ── GUEST LANDING PAGE ─────────────────────────────────────── -->
  <template v-else>
    <div class="min-h-screen relative">
      <v-container class="pa-0 relative z-10" fluid>
        <div class="hero-content py-16 px-4 text-center">
          <v-container>
            <h1 class="text-h2 font-weight-black mb-4 animate-fade-in tracking-tight">
              {{ t('home.heroTitle') }} <span class="text-primary">{{ t('home.heroHighlight') }}</span>
            </h1>
            <p class="text-h6 text-medium-emphasis mb-8 mx-auto animate-fade-in-delay" style="max-width: 600px;">
              {{ t('home.heroSubtitle') }}
            </p>
            <div class="d-flex justify-center flex-wrap gap-4 animate-fade-in-delay-2">
              <v-btn class="mb-2 px-8" color="primary" to="/stores">
                {{ t('home.exploreStores') }}
              </v-btn>
              <v-btn class="ml-sm-4 mb-2 px-8" to="/tips" variant="outlined">
                {{ t('home.getTips') }}
              </v-btn>
            </div>
          </v-container>
        </div>
      </v-container>

      <v-container class="py-16 relative z-10">
        <v-row>
          <component :is="m.guestFrontPageComponent" v-for="m in guestModules" :key="m.key"/>
        </v-row>
      </v-container>
    </div>
  </template>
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
</style>
