<script setup lang="ts">
definePage({meta: {titleKey: null}})

import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {getEnabledModules} from '@/modules'
import {useAuth} from '@/modules/users/composables/useAuth'
import DashboardIntro from '@/components/home/DashboardIntro.vue'
import HomeHero from '@/components/home/HomeHero.vue'

const {t} = useI18n()
const {user} = useAuth()
const {can} = useAbility<AppAbility>()

const dashboardModules = computed(() =>
    getEnabledModules().filter(
        (m): m is AppModule & { frontPageComponent: NonNullable<AppModule['frontPageComponent']> } =>
            'frontPageComponent' in m && !!m.frontPageComponent && can('read', m.key as Subject),
    ),
)

const newsModule = computed(() => dashboardModules.value.find((m) => m.key === 'News'))
const recentModules = computed(() => dashboardModules.value.filter((m) => m.key !== 'News'))

const guestModules = computed(() =>
    getEnabledModules().filter(
        (m): m is AppModule & {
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
      <DashboardIntro class="mb-6"/>
      <v-row v-if="newsModule">
        <component :is="newsModule.frontPageComponent"/>
      </v-row>
      <section aria-labelledby="dashboard-recent-title">
        <h2 id="dashboard-recent-title" class="font-heading text-xl font-bold mb-4">{{ t('home.dashboard.recentTitle') }}</h2>
        <v-row>
          <component :is="m.frontPageComponent" v-for="m in recentModules" :key="m.key"/>
        </v-row>
      </section>
    </v-container>
  </template>

  <!-- ── GUEST LANDING PAGE ─────────────────────────────────────── -->
  <template v-else>
    <div>
      <HomeHero/>

      <v-container class="pb-16">
        <p class="font-heading italic text-on-surface/60 mt-16 mb-2">{{ t('home.modules.kicker') }}</p>
        <section
            aria-labelledby="module-grid-title"
            class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 border-t border-l border-line"
        >
          <h2 class="sr-only" id="module-grid-title">{{ t('home.modules.title') }}</h2>
          <component :is="m.guestFrontPageComponent" v-for="m in guestModules" :key="m.key"/>
        </section>
      </v-container>
    </div>
  </template>
</template>
