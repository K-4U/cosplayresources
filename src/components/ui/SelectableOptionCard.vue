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
      :class="['tactile-card selectable-card', selected ? 'selectable-card--active' : '']"
      :role="role"
      :tabindex="0"
      elevation="0"
      style="cursor: pointer;"
      @click="select"
      @keydown="handleKeydown"
  >
    <v-card-text class="pa-4 text-center">
      <div class="mb-2">
        <span
            v-if="iconText"
            :class="(!iconColor && selected) ? 'text-primary' : ''"
            :style="iconColor ? {color: iconColor, fontSize: '26px', fontWeight: 'bold', letterSpacing: '-1px'} : {fontSize: '26px', fontWeight: 'bold', letterSpacing: '-1px'}"
        >{{ iconText }}</span>
        <div v-else-if="iconCount && iconCount > 1" class="d-flex justify-center gap-1">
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
      <div class="font-weight-bold text-body-medium">{{ title }}</div>
      <div v-if="subtitle" class="text-body-small text-medium-emphasis mt-1">{{ subtitle }}</div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.selectable-card {
  border: 2px solid transparent !important;
  transition: border-color 0.2s ease, transform 0.15s ease;
}

.selectable-card:hover {
  transform: translateY(-2px);
}

.selectable-card:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.selectable-card--active {
  border-color: rgb(var(--v-theme-primary)) !important;
}
</style>
