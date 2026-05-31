<script lang="ts" setup>
import {ref} from 'vue'
import type {InsertContentGenerator} from 'md-editor-v3'
import {DropdownToolbar} from 'md-editor-v3'

const props = defineProps<{
  insert?: (generator: InsertContentGenerator) => void
}>()

const visible = ref(false)

const EMOJIS = [
  '😀', '😂', '😍', '😭', '😊', '🥰', '😎', '🤔', '😅', '😤',
  '🙄', '😴', '🥺', '🤩', '😇', '🤣', '😩', '😬', '🤗', '😔',
  '👍', '👎', '👌', '✌️', '👏', '🙌', '🤝', '👋', '💪', '🤞',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '💕', '💯', '🔥', '⭐',
  '🎉', '🎊', '🎯', '✅', '❌', '⚠️', '💡', '📌', '🌟', '💎',
  '🏆', '🎮', '🎨', '🧵', '🪡', '🪢', '🎭', '👗', '👘', '🥻',
]

function insertEmoji(emoji: string) {
  props.insert?.(() => ({
    targetValue: emoji,
    select: false,
  }))
  visible.value = false
}
</script>

<template>
  <DropdownToolbar
      :visible="visible"
      title="Emoji"
      @onChange="(val: boolean) => visible = val"
  >
    <svg fill="currentColor" height="15" viewBox="0 0 24 24" width="15">
      <path
          d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"/>
    </svg>

    <template #overlay>
      <div class="emoji-picker">
        <button
            v-for="emoji in EMOJIS"
            :key="emoji"
            class="emoji-btn"
            type="button"
            @click.stop="insertEmoji(emoji)"
        >{{ emoji }}
        </button>
      </div>
    </template>
  </DropdownToolbar>
</template>

<style scoped>
.emoji-picker {
  display: grid;
  grid-template-columns: repeat(10, 1fr);
  gap: 2px;
  padding: 8px;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(12px);
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.5);
  max-width: 260px;
}

.emoji-btn {
  font-size: 18px;
  padding: 4px;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.1s;
  border: none;
  background: none;
  line-height: 1;
}

.emoji-btn:hover {
  background: rgba(0, 0, 0, 0.08);
}
</style>
