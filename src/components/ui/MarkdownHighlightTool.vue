<script lang="ts" setup>
import type {InsertContentGenerator} from 'md-editor-v3'
import {NormalToolbar} from 'md-editor-v3'

const props = defineProps<{
  insert?: (generator: InsertContentGenerator) => void
}>()

function handleClick() {
  props.insert?.((selectedText) => {
    if (selectedText) {
      return {
        targetValue: `==${selectedText}==`,
        select: false,
      }
    }
    return {
      targetValue: '==highlighted text==',
      select: true,
      deviationStart: 2,
      deviationEnd: -2,
    }
  })
}
</script>

<template>
  <NormalToolbar title="Highlight" @onClick="handleClick">
    <svg fill="currentColor" height="15" viewBox="0 0 24 24" width="15">
      <path
          d="M7 22H4a1 1 0 0 1 0-2h3v-1.27l-3.2-3.2a2 2 0 0 1 0-2.83l7-7a2 2 0 0 1 2.83 0l5.66 5.66a2 2 0 0 1 0 2.83l-7 7V22z"
          opacity=".3"/>
      <path
          d="M7 22H4a1 1 0 0 1 0-2h3v-1.27l-3.2-3.2a2 2 0 0 1 0-2.83l7-7a2 2 0 0 1 2.83 0l5.66 5.66a2 2 0 0 1 0 2.83l-7 7V22zm1.41-3H10l6.29-6.29-1.41-1.41L14.71 12l-1.12 1.12-2.83-2.83 1.12-1.12-1.41-1.41L8 11.88v.12l-1.29 1.29L8 14.41V19zM19 7l-1.59-1.59a2 2 0 0 0-2.82 0L13 7l3 3 3-3z"/>
    </svg>
  </NormalToolbar>
</template>
