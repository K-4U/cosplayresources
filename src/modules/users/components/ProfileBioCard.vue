<script setup lang="ts">
import {computed} from 'vue'
import {marked} from 'marked'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'

const {t} = useI18n()

const props = defineProps<{
  profile: Schema['Profile']['type']
}>()

const bioHtml = computed(() => {
  if (!props.profile.bio?.trim()) return ''
  const raw = marked.parse(props.profile.bio) as string
  return raw.replace(/<img[^>]*>/gi, '')
})
</script>

<template>
  <v-card class="h-full">
    <v-card-text class="p-6">
      <div class="flex items-center gap-2 mb-4">
        <v-icon color="primary">mdi:text-account</v-icon>
        <span class="text-[22px] leading-7 font-heading font-bold">{{ t('publicProfile.aboutMe') }}</span>
      </div>
      <div v-if="bioHtml" class="text-[0.9rem] leading-[1.65]
          [&_p]:mt-0 [&_p]:mb-[0.5em] [&_p:last-child]:mb-0
          [&_:is(h1,h2,h3)]:font-semibold [&_:is(h1,h2,h3)]:mt-[0.6em] [&_:is(h1,h2,h3)]:mb-[0.25em]
          [&_:is(ul,ol)]:pl-[1.3em] [&_:is(ul,ol)]:mb-[0.5em]
          [&_blockquote]:border-l-3 [&_blockquote]:border-primary [&_blockquote]:pl-2.5 [&_blockquote]:my-[0.4em] [&_blockquote]:opacity-80
          [&_code]:bg-[rgba(128,128,128,0.15)] [&_code]:px-[0.3em] [&_code]:py-[0.1em] [&_code]:rounded-[4px] [&_code]:font-[family-name:ui-monospace,monospace] [&_code]:text-[0.85em]
          [&_strong]:font-semibold [&_a]:text-primary" v-html="bioHtml"/>
      <p v-else class="text-sm text-medium-emphasis italic">{{ t('publicProfile.noBio') }}</p>
    </v-card-text>
  </v-card>
</template>
