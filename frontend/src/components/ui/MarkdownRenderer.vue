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
  <div :class="{'md-compact': compact}">
    <MdPreview
        :model-value="content"
        :theme="isDark ? 'dark' : 'light'"
    />
  </div>
</template>

<style scoped>
.md-compact :deep(h1),
.md-compact :deep(h2),
.md-compact :deep(h3) {
  font-size: 1em;
}
</style>
