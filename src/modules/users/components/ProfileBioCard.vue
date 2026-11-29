<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import TapedSectionCard from '@/components/layout/TapedSectionCard.vue'
import MarkdownRenderer from '@/components/ui/MarkdownRenderer.vue'

defineProps<{
  profile: Schema['Profile']['type']
}>()

const {t} = useI18n()
</script>

<template>
  <TapedSectionCard :tape-seed="profile.userId" :title="t('publicProfile.aboutMe')" class="[&_.v-card]:bg-card!" icon="mdi:text-account">
    <MarkdownRenderer v-if="profile.bio?.trim()" :content="profile.bio" :heading-offset="2"/>
    <p v-else class="m-0 text-sm text-medium-emphasis italic">{{ t('publicProfile.noBio') }}</p>
  </TapedSectionCard>
</template>
