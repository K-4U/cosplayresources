<script lang="ts" setup>
const props = withDefaults(defineProps<{
  selected: boolean
  icon: string
  title: string
  subtitle?: string
  iconSize?: number
  iconText?: string
  iconColor?: string
  iconCount?: number
  role?: 'button' | 'radio'
}>(), {
  role: 'radio',
})

const emit = defineEmits<{
  select: []
}>()

function select() {
  emit('select')
}

function moveRadioSelection(currentTarget: EventTarget | null, direction: 1 | -1) {
  const current = currentTarget instanceof HTMLElement ? currentTarget : null
  const group = current?.closest('[role="radiogroup"]')
  if (!current || !group) return

  const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
  const currentIndex = radios.indexOf(current)
  if (currentIndex === -1 || radios.length === 0) return

  const nextIndex = (currentIndex + direction + radios.length) % radios.length
  const nextRadio = radios[nextIndex]
  nextRadio.focus()
  nextRadio.click()
}

function handleKeydown(event: KeyboardEvent) {
  switch (event.key) {
    case ' ':
    case 'Enter':
      event.preventDefault()
      select()
      return
    case 'ArrowRight':
    case 'ArrowDown':
      if (props.role !== 'radio') return
      event.preventDefault()
      moveRadioSelection(event.currentTarget, 1)
      return
    case 'ArrowLeft':
    case 'ArrowUp':
      if (props.role !== 'radio') return
      event.preventDefault()
      moveRadioSelection(event.currentTarget, -1)
      return
  }
}
</script>

<template>
  <v-card
      :aria-checked="role === 'radio' ? selected : undefined"
      :aria-pressed="role === 'button' ? selected : undefined"
      :class="[
        'cursor-pointer border-2 transition-[border-color,translate] duration-200 ease-[ease] hover:-translate-y-0.5',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        selected ? 'border-primary' : 'border-transparent',
      ]"
      :role="role"
      :tabindex="0"
      @click="select"
      @keydown="handleKeydown"
  >
    <v-card-text class="p-4 text-center">
      <div class="mb-2">
        <span
            v-if="iconText"
            :class="(!iconColor && selected) ? 'text-primary' : ''"
            :style="iconColor ? {color: iconColor} : undefined"
            class="text-[26px] font-bold tracking-[-1px]"
        >{{ iconText }}</span>
        <div v-else-if="iconCount && iconCount > 1" class="flex justify-center gap-1">
          <v-icon
              v-for="n in iconCount"
              :key="n"
              :color="iconColor ?? (selected ? 'primary' : undefined)"
              :size="iconSize ?? 24"
              class="text-medium-emphasis"
          >{{ icon }}
          </v-icon>
        </div>
        <v-icon
            v-else
            :color="iconColor ?? (selected ? 'primary' : undefined)"
            :size="iconSize ?? 30"
            class="text-medium-emphasis"
        >{{ icon }}
        </v-icon>
      </div>
      <div class="font-bold text-sm">{{ title }}</div>
      <div v-if="subtitle" class="text-xs text-medium-emphasis mt-1">{{ subtitle }}</div>
    </v-card-text>
  </v-card>
</template>
