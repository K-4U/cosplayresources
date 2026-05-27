<script setup lang="ts">
import {computed} from 'vue'
import {marked} from 'marked'
import type {Schema} from '../../../../amplify/data/resource'
import ProfileSocialLinks from './ProfileSocialLinks.vue'

const props = defineProps<{
  profile: Schema['Profile']['type']
  externalLinks: Array<{ key: string; label: string; icon: string; url: string }>
  textLinks: Array<{ key: string; label: string; icon: string; value: string }>
}>()

const bioHtml = computed(() => {
  if (!props.profile.bio?.trim()) return ''
  const raw = marked.parse(props.profile.bio) as string
  return raw.replace(/<img[^>]*>/gi, '')
})
</script>

<template>
  <v-card class="glass-card h-100" elevation="0">
    <v-card-text class="pa-6">
      <div v-if="bioHtml" class="bio-content mb-4" v-html="bioHtml"/>
      <p v-else class="text-body-2 text-medium-emphasis mb-4 font-italic">No bio yet.</p>

      <ProfileSocialLinks
          v-if="externalLinks.length || textLinks.length"
          :external-links="externalLinks"
          :text-links="textLinks"
      />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.bio-content {
  font-size: 0.9rem;
  line-height: 1.65;
}

.bio-content :deep(p) {
  margin-top: 0;
  margin-bottom: 0.5em;
}

.bio-content :deep(p:last-child) {
  margin-bottom: 0;
}

.bio-content :deep(h1),
.bio-content :deep(h2),
.bio-content :deep(h3) {
  font-weight: 600;
  margin-top: 0.6em;
  margin-bottom: 0.25em;
}

.bio-content :deep(ul),
.bio-content :deep(ol) {
  padding-left: 1.3em;
  margin-bottom: 0.5em;
}

.bio-content :deep(blockquote) {
  border-left: 3px solid rgb(var(--v-theme-primary));
  padding-left: 10px;
  margin: 0.4em 0;
  opacity: 0.8;
}

.bio-content :deep(code) {
  background: rgba(128, 128, 128, 0.15);
  padding: 0.1em 0.3em;
  border-radius: 4px;
  font-family: ui-monospace, monospace;
  font-size: 0.85em;
}

.bio-content :deep(strong) {
  font-weight: 600;
}

.bio-content :deep(a) {
  color: rgb(var(--v-theme-primary));
}
</style>
