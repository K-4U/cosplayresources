<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'

/**
 * Decorative washi-tape that "tapes" a card to the page. Render it as a sibling of the card inside
 * a `relative` wrapper: cards clip their overflow, so tape placed inside one would be cut in half.
 *
 * Small parents (grid cards) get one strip at the top center; wide parents (detail cards) get tape on both top
 * corners. The parent's width is measured, so there is nothing to configure.
 *
 * Color (terracotta, olive, kraft, mustard, blue, rose or teal) and the small angle variation come from `seed`
 * (e.g. the item id), so every card keeps the same tape on every render.
 */
const props = defineProps<{
  seed: string
  /** Short text on a red strip at the top center, e.g. to flag a draft. On wide parents it comes on top of the corner tapes; on small ones it replaces the plain strip. */
  label?: string
  /** Hides the tape below this breakpoint: when cards stack, only the top card is taped and the rest hang on thread. */
  showFrom?: 'md' | 'lg'
}>()

const HIDDEN_BELOW = {md: 'max-md:hidden', lg: 'max-lg:hidden'} as const

const LARGE_PARENT_MIN_WIDTH = 650

const tapeEls = ref<HTMLElement[]>([])
const parentWidth = ref(0)
const large = computed(() => parentWidth.value >= LARGE_PARENT_MIN_WIDTH)

let observer: ResizeObserver | undefined

onMounted(() => {
  const parent = tapeEls.value[0]?.parentElement
  if (!parent) return

  observer = new ResizeObserver(([entry]) => { parentWidth.value = entry.contentRect.width })
  observer.observe(parent)
})

onBeforeUnmount(() => observer?.disconnect())

const COLORS = [
  'bg-primary/50',
  'bg-secondary/45',
  'bg-line-strong/70',
  'bg-warning/45',
  'bg-info/40',
  'bg-rose-300/60',
  'bg-teal-300/55',
] as const

function hashSeed(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index++) {
    hash = Math.trunc(hash * 31 + value.charCodeAt(index))
  }
  return Math.abs(hash)
}

const LABEL_CLASS = 'bg-error/80 text-center text-[9px] leading-[18px] font-bold tracking-wide text-white uppercase'

type Tape = {position: string; angle: number; color: string; text?: string}

const tapes = computed<Tape[]>(() => {
  const hash = hashSeed(props.seed)
  const tilt = (Math.floor(hash / 3) % 7) - 3
  const otherTilt = (Math.floor(hash / 7) % 7) - 3
  const color = COLORS[hash % COLORS.length]
  const otherColor = COLORS[(hash + 3) % COLORS.length]

  const center = {position: '-top-2.5 left-1/2 -translate-x-1/2 w-[72px]', angle: tilt, color}
  const corners = [
    {position: 'top-0.5 -left-5 w-16', angle: -45 + tilt, color},
    {position: 'top-0.5 -right-5 w-16', angle: 45 + otherTilt, color: otherColor},
  ]
  const labelled = {...center, color: LABEL_CLASS, text: props.label}

  if (props.label) return large.value ? [...corners, labelled] : [labelled]

  return large.value ? corners : [center]
})
</script>

<template>
  <span
      v-for="(tape, index) in tapes"
      :key="index"
      ref="tapeEls"
      :aria-hidden="tape.text ? undefined : true"
      :class="[tape.position, tape.color, showFrom && HIDDEN_BELOW[showFrom]]"
      :style="{rotate: `${tape.angle}deg`}"
      class="pointer-events-none absolute z-10 h-5 border-y border-black/10 shadow-sm"
  >{{ tape.text }}</span>
</template>
