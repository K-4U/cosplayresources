<script lang="ts" setup>
import {watch} from 'vue'
import BottomSheetMenu from '@/components/ui/BottomSheetMenu.vue'

/** A colour swatch that opens the colour picker. Starts with a random colour when there is none yet. */
defineProps<{ label: string }>()
const color = defineModel<string>({required: true})

function randomColor(): string {
  const hue = Math.floor(Math.random() * 360)
  return hslToHex(hue, 65, 55)
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}

watch(color, value => {
  if (!value) color.value = randomColor()
}, {immediate: true})
</script>

<template>
  <div class="flex items-center gap-2">
    <BottomSheetMenu :close-on-content-click="false" :title="label" location="bottom">
      <template #activator="{props: mp}">
        <v-btn :aria-label="label" :style="{background: color}" :title="label" icon size="small" v-bind="mp"/>
      </template>
      <v-color-picker v-model="color" :modes="['hex']" class="mx-auto" mode="hex"/>
    </BottomSheetMenu>
    <span class="text-xs text-medium-emphasis uppercase">{{ color }}</span>
  </div>
</template>
