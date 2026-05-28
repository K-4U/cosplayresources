<script lang="ts" setup>
import {computed, ref, watch} from 'vue'
import {getUrl} from 'aws-amplify/storage'
import type {Schema} from '../../../../amplify/data/resource'

const props = defineProps<{
  profile?: Schema['Profile']['type'] | null
  src?: string | null
  size?: number | string
}>()

const avatarPalette = ['#7c3aed', '#2563eb', '#0891b2', '#059669', '#db2777', '#ea580c']

const name = computed(() => props.profile?.nickname || props.profile?.username || '')

const color = computed(() => {
  const source = props.profile?.username || ''
  if (!source) return avatarPalette[0]
  const hash = [...source].reduce((n, c) => n + c.charCodeAt(0), 0)
  return avatarPalette[hash % avatarPalette.length]
})

const initials = computed(() => {
  const source = name.value.trim().replace(/^@/, '')
  if (!source) return '?'
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return parts.slice(0, 2).map(p => p[0]).join('').toUpperCase()
})

const resolvedSrc = ref<string | null>(null)

watch(
    () => [props.src, props.profile?.profilePic] as const,
    async ([src, picPath]) => {
      if (src) {
        resolvedSrc.value = src
        return
      }
      if (!picPath) {
        resolvedSrc.value = null
        return
      }
      try {
        const {url} = await getUrl({path: picPath})
        resolvedSrc.value = url.toString()
      } catch {
        resolvedSrc.value = null
      }
    },
    {immediate: true}
)
</script>

<template>
  <v-avatar :color="color" :size="size ?? 40">
    <v-img v-if="resolvedSrc" :src="resolvedSrc" cover/>
    <span v-else class="font-weight-bold text-white" style="font-size: 0.8em;">{{ initials }}</span>
  </v-avatar>
</template>
