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
      <h1 class="text-headline-medium font-weight-black mb-2">{{ t('home.dashboard.title') }}</h1>
      <p class="text-medium-emphasis mb-6">{{ t('home.dashboard.subtitle') }}</p>
      <v-row>
        <component :is="m.frontPageComponent" v-for="m in dashboardModules" :key="m.key"/>
      </v-row>
    </v-container>
  </template>

  <!-- ── GUEST LANDING PAGE ─────────────────────────────────────── -->
  <template v-else>
    <div class="guest-landing">
      <header aria-labelledby="page-title" class="intro-banner">
        <v-container>
          <div class="intro-banner-layout">
            <div class="intro-banner-text">
              <h1 class="intro-heading animate-fade-in" id="page-title">
                {{ t('home.heroTitle') }} <mark class="intro-heading-accent">{{ t('home.heroHighlight') }}</mark>
              </h1>
              <p class="intro-description animate-fade-in-delay">
                {{ t('home.heroSubtitle') }}
              </p>
              <nav aria-label="Primary actions" class="layout-cluster animate-fade-in-delay-2">
                <v-btn class="px-8" color="primary" to="/stores">
                  {{ t('home.exploreStores') }}
                </v-btn>
                <v-btn class="px-8" to="/tips" variant="outlined">
                  {{ t('home.getTips') }}
                </v-btn>
              </nav>
            </div>
            <figure aria-hidden="true" class="intro-decoration animate-fade-in-delay-2">
              <span class="intro-decoration-tape"></span>
              <span class="intro-decoration-frame"></span>
            </figure>
          </div>
        </v-container>
      </header>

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
  background: transparent;
  color: var(--color-accent);
  font-style: italic;
  padding: 0;
}

.intro-description {
  font-size: 1.125rem;
  color: var(--color-ink-muted);
  max-width: 42ch;
  margin-bottom: var(--space-4);
}

.intro-decoration {
  position: relative;
  margin: 0;
  aspect-ratio: 4 / 3;
  background: var(--color-surface-raised);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sharp);
}

.intro-decoration-frame {
  position: absolute;
  inset: var(--space-4);
  border: 2px dashed var(--color-border-strong);
}

.intro-decoration-tape {
  position: absolute;
  top: -0.75rem;
  left: 50%;
  width: 5rem;
  height: 1.5rem;
  background: rgba(181, 80, 47, 0.35);
  border: 1px solid rgba(181, 80, 47, 0.4);
  transform: translateX(-50%) rotate(-2deg);
}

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
