<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import ColorChip from '@/components/ui/ColorChip.vue'

/**
 * One name in the tip tag picker. Picked, it is filled with its category's color; a name that several categories have
 * unfolds and shows them, with the chosen ones filled.
 */
const props = defineProps<{
  name: string
  scopes: { id: string; name: string; color?: string | null }[]
  picked: boolean
  /** Ids of the chosen scopes. */
  chosen: string[]
  /** Always shows the scopes, also when there is only one. */
  unfolded?: boolean
  /** What the scopes ask, for screen readers. */
  question: string
  error?: boolean
}>()

const emit = defineEmits<{ toggle: []; choose: [scopeId: string] }>()

const {t} = useI18n()

const isUnfolded = computed(() => props.unfolded || (props.picked && props.scopes.length > 1))
const frame = computed(() => {
  if (props.error) return 'border-solid border-error'
  return props.chosen.length ? 'border-solid border-line-strong' : 'border-dashed border-primary'
})
</script>

<template>
  <div class="flex max-w-full">
    <div v-if="isUnfolded" :aria-label="question" :class="frame" class="inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl border p-0.5" role="group">
      <button
          :aria-label="t('tips.tagPicker.remove', {name})"
          class="flex min-h-6.5 cursor-pointer items-center gap-1 rounded-full border-0 bg-transparent px-2 text-xs font-semibold text-inherit hover:text-primary"
          data-name
          type="button"
          @click="emit('toggle')"
      >
        {{ name }}
        <v-icon aria-hidden="true" icon="mdi:close" size="14"/>
      </button>
      <ColorChip
          v-for="scope in scopes"
          :key="scope.id"
          :aria-pressed="chosen.includes(scope.id)"
          :fill="chosen.includes(scope.id) ? scope.color : undefined"
          size="small"
          class="scope"
          data-scope
          tag="button"
          type="button"
          @click="emit('choose', scope.id)"
      >
        <v-expand-x-transition>
          <span v-if="chosen.includes(scope.id)" class="inline-flex">
            <v-icon aria-hidden="true" icon="mdi:check" size="14" start/>
          </span>
        </v-expand-x-transition>
        {{ scope.name }}
      </ColorChip>
    </div>

    <ColorChip
        v-else
        :aria-pressed="picked"
        :fill="picked ? scopes[0]?.color : undefined"
        size="small"
        data-name
        tag="button"
        type="button"
        @click="emit('toggle')"
    >
      <v-expand-x-transition>
        <span v-if="picked" class="inline-flex">
          <v-icon aria-hidden="true" icon="mdi:check" size="14" start/>
        </span>
      </v-expand-x-transition>
      {{ name }}
    </ColorChip>
  </div>
</template>

<style scoped>
/* The categories slide out of the name when it unfolds. */
.scope {
  animation: unfold 200ms ease-out;
}

@keyframes unfold {
  from {
    opacity: 0;
    transform: translateX(-12px);
  }
}
</style>
