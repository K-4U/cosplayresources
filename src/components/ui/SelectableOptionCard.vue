<script lang="ts" setup>
const props = withDefaults(defineProps<{
  selected: boolean
  icon: string
  title: string
  subtitle?: string
  iconSize?: number
  iconText?: string
  /** Vuetify theme color (e.g. `success`) that sets this option apart: tinted card, colored icon and title. */
  color?: string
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
        selected ? 'border-primary' : 'border-line-strong hover:border-primary/50',
      ]"
      :style="color ? {backgroundColor: `rgba(var(--v-theme-${color}), 0.14)`} : undefined"
      :role="role"
      :tabindex="0"
      @click="select"
      @keydown="handleKeydown"
  >
    <!-- Selection mark, so an unselected card still reads as a choice and hover is not mistaken for selected. -->
    <v-icon
        :color="selected ? 'primary' : undefined"
        :class="['absolute top-2 right-2', selected ? '' : 'text-medium-emphasis']"
        :icon="selected ? 'mdi:check-circle' : 'mdi:circle-outline'"
        aria-hidden="true"
        size="20"
    />
    <v-card-text class="p-4 text-center">
      <div class="mb-2">
        <span
            v-if="iconText"
            :class="color ? `text-${color}` : selected ? 'text-primary' : ''"
            class="text-[26px] font-bold tracking-[-1px]"
        >{{ iconText }}</span>
        <div v-else-if="iconCount && iconCount > 1" class="flex justify-center gap-1">
          <v-icon
              v-for="n in iconCount"
              :key="n"
              :color="color ?? (selected ? 'primary' : undefined)"
              :size="iconSize ?? 24"
              class="text-medium-emphasis"
          >{{ icon }}
          </v-icon>
        </div>
        <v-icon
            v-else
            :color="color ?? (selected ? 'primary' : undefined)"
            :size="iconSize ?? 30"
            class="text-medium-emphasis"
        >{{ icon }}
        </v-icon>
      </div>
      <div :class="color ? `text-${color}` : ''" class="font-bold text-sm">{{ title }}</div>
      <div v-if="subtitle" class="text-xs text-medium-emphasis mt-1">{{ subtitle }}</div>
    </v-card-text>
  </v-card>
</template>
