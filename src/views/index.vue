<script setup lang="ts">
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {MODULES} from '@/modules'
import {useAuth} from '@/modules/users/composables/useAuth'
import DashboardIntro from '@/components/home/DashboardIntro.vue'
import HomeHero from '@/components/home/HomeHero.vue'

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
      <DashboardIntro class="mb-6"/>
      <v-row>
        <component :is="m.frontPageComponent" v-for="m in dashboardModules" :key="m.key"/>
      </v-row>
    </v-container>
  </template>

  <!-- ── GUEST LANDING PAGE ─────────────────────────────────────── -->
  <template v-else>
    <div class="guest-landing">
      <HomeHero/>

      <v-container class="pb-16">
        <p class="module-grid-label">{{ t('home.modulesKicker') }}</p>
        <section aria-labelledby="module-grid-title" class="layout-bordered-grid module-grid">
          <h2 class="visually-hidden" id="module-grid-title">{{ t('home.modulesTitle') }}</h2>
          <component :is="m.guestFrontPageComponent" v-for="m in guestModules" :key="m.key"/>
        </section>
      </v-container>
    </div>
  </template>
</template>

<style scoped>
.module-grid-label {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--color-ink-muted);
  margin-top: var(--space-6);
  margin-bottom: var(--space-2);
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
