<script setup lang="ts">
import {computed} from 'vue'
import {useTheme} from 'vuetify'
import {MdPreview} from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  content: string
  compact?: boolean
}>()

const theme = useTheme()
const isDark = computed(() => theme.global.current.value.dark)
</script>

<template>
  <div :class="compact ? '[&_:is(h1,h2,h3)]:text-[1em]!' : ''">
    <MdPreview
        :model-value="content"
        :theme="isDark ? 'dark' : 'light'"
    />
  </div>
</template>
