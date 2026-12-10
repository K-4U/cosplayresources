<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import WashiTape from '@/components/ui/WashiTape.vue'
import type {SettingsTab} from '@/modules/settingsEntries'

defineProps<{ tabs: readonly SettingsTab[]; activeSlug?: string }>()

const {t} = useI18n()
</script>

<template>
  <!-- Links, not ARIA tabs: every tab is its own URL. -->
  <div class="relative min-w-0">
    <WashiTape seed="preferences-nav"/>
    <nav :aria-label="t('preferences.navLabel')" class="paper p-2">
    <ul class="m-0 flex list-none flex-col gap-1 p-0">
      <li v-for="tab in tabs" :key="tab.slug">
        <router-link
            v-slot="{href, navigate}"
            :to="`/preferences/${tab.slug}`"
            custom
        >
          <a
              :aria-current="tab.slug === activeSlug ? 'page' : undefined"
              :class="tab.slug === activeSlug ? 'bg-primary/10 font-bold text-primary-darken-1' : 'text-on-surface hover:bg-on-surface/5'"
              :href="href"
              class="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm no-underline"
              @click="navigate"
          >
            <v-icon :color="tab.slug === activeSlug ? 'primary' : undefined" size="20">{{ tab.icon }}</v-icon>
            <span class="min-w-0 flex-1">{{ t(tab.titleKey) }}</span>
            <v-icon aria-hidden="true" class="md:hidden" size="18">mdi:chevron-right</v-icon>
          </a>
        </router-link>
      </li>
    </ul>
    </nav>
  </div>
</template>
