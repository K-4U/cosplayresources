<script setup lang="ts">
definePage({meta: {titleKey: null}})

import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {getEnabledModules, isModuleEnabled} from '@/modules'
import {useAuth} from '@/modules/users/composables/useAuth'
import DashboardIntro from '@/components/home/DashboardIntro.vue'
import HomeHero from '@/components/home/HomeHero.vue'
import HomeJoin from '@/components/home/HomeJoin.vue'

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

const guestSection = (key: string) => getEnabledModules().find(m => m.key === key)?.guestFrontPageComponent
/** The big sections in page order: stores and tips are what visitors come for. News is a slim strip above them. */
const GUEST_SECTIONS = ['Store', 'Tip']
const guestSections = computed(() => GUEST_SECTIONS.map(guestSection).filter(section => !!section))
const guestNews = computed(() => guestSection('News'))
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

      <div class="relative">
        <component :is="guestNews" v-if="guestNews"/>
        <v-container class="flex flex-col gap-16 pt-24 pb-16">
          <component :is="section" v-for="(section, index) in guestSections" :key="index"/>
          <HomeJoin v-if="isModuleEnabled('User')"/>
        </v-container>
      </div>
    </div>
  </template>
</template>
