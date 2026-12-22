<script setup lang="ts">
definePage({meta: {titleKey: null}})

import {computed} from 'vue'
import {getEnabledModules, isModuleEnabled} from '@/modules'
import {useAuth} from '@/modules/users/composables/useAuth'
import DashboardIntro from '@/components/home/DashboardIntro.vue'
import HomeHero from '@/components/home/HomeHero.vue'
import HomeJoin from '@/components/home/HomeJoin.vue'

const {user} = useAuth()

/** The sections in page order: stores and tips are what visitors come for. News is a slim strip above them. */
const GUEST_SECTIONS = ['Store', 'Tip']
/** Loose comments mean little to somebody who does not know the community yet, so only members get them. */
const MEMBER_SECTIONS = [...GUEST_SECTIONS, 'Comment']

const homeSection = (key: string) => getEnabledModules().find(m => m.key === key)?.homeSection
const news = computed(() => homeSection('News'))
const sections = computed(() =>
    (user.value ? MEMBER_SECTIONS : GUEST_SECTIONS).flatMap(key => {
      const component = homeSection(key)
      return component ? [{key, component}] : []
    }),
)
</script>

<template>
  <div>
    <DashboardIntro v-if="user"/>
    <HomeHero v-else/>

    <div class="relative">
      <component :is="news" v-if="news"/>
      <v-container class="flex flex-col gap-16 pt-24 pb-16">
        <component :is="section.component" v-for="section in sections" :key="section.key"/>
        <HomeJoin v-if="!user && isModuleEnabled('User')"/>
      </v-container>
    </div>
  </div>
</template>
