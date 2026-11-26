<script lang="ts" setup>
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {
  featuredEntryName,
  featuredOnHome,
  getFeaturedActivationBlock,
  getFeaturedEntryState,
} from '@/modules/featured/adminState'
import {FEATURED_MAX_ACTIVE} from '@/modules/featured/config'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import {featuredVariantUrl} from '@/utils/featured'

const props = defineProps<{
  entry: FeaturedCosplayRecord
  /** All entries of the list: the row derives its home-page position and the 12-photo cap from them. */
  entries: FeaturedCosplayRecord[]
  /** Shows the reorder controls (move buttons and drag handle). */
  orderable?: boolean
  dragging?: boolean
  dropTarget?: boolean
}>()

const emit = defineEmits<{
  toggle: [active: boolean]
  move: [direction: 'up' | 'down']
  delete: []
  dragstart: [event: DragEvent]
  dragend: []
  dragover: [event: DragEvent]
  dragleave: []
  drop: [event: DragEvent]
}>()

const {t} = useI18n()

// Ticks while the page is open, so "taking too long" appears on its own.
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, 30_000)
})
onBeforeUnmount(() => clearInterval(clock))

const onHome = computed(() => featuredOnHome(props.entries))
/** 1-based position in the "On the home page" list (0 when the entry is not shown). */
const position = computed(() => onHome.value.findIndex(candidate => candidate.id === props.entry.id) + 1)

const name = computed(() => featuredEntryName(props.entry, t('featured.admin.untitled')))
const state = computed(() => getFeaturedEntryState(props.entry, now.value))
const messageId = computed(() => `featured-row-message-${props.entry.id}`)
const helpId = computed(() => `featured-row-help-${props.entry.id}`)

const creditsText = computed(() => {
  const cosplayer = props.entry.cosplayer?.name?.trim() || '-'
  const photographer = props.entry.photographer?.name?.trim()
  return photographer
      ? t('featured.admin.list.credits', {cosplayer, photographer})
      : t('featured.admin.list.creditsCosplayerOnly', {cosplayer})
})

const failedReason = computed(() => t(`featured.admin.reasons.${state.value.reason ?? 'error'}`))

/** Why this entry is (not) visible on the home page. */
const visibility = computed(() => {
  const {hasPhoto, pending} = state.value
  if (!hasPhoto) {
    if (pending === 'processing') return t('featured.admin.visibility.processing')
    if (pending === 'tooLong') return t('featured.admin.visibility.processingTooLong')
    if (pending === 'failed') return t('featured.admin.visibility.failed', {reason: failedReason.value})
    return t('featured.admin.visibility.noPhoto')
  }
  if (!props.entry.active) return t('featured.admin.visibility.switchedOff')
  if (pending === 'processing') return t('featured.admin.visibility.replacing')
  if (pending === 'tooLong') return t('featured.admin.visibility.processingTooLong')
  return t('featured.admin.visibility.shown', {position: position.value, total: onHome.value.length})
})

const replaceFailed = computed(() => state.value.hasPhoto && state.value.pending === 'failed')

const activationBlock = computed(() =>
    getFeaturedActivationBlock(props.entry, onHome.value.length - (props.entry.active ? 1 : 0)),
)
const canSwitchOn = computed(() => activationBlock.value === null)

/** Inline explanation of why the switch cannot be turned on (referenced by `aria-describedby`). */
const switchHelp = computed(() => {
  if (props.entry.active || canSwitchOn.value) return ''
  if (activationBlock.value === 'cap') return t('featured.admin.visibility.capReached', {max: FEATURED_MAX_ACTIVE})
  const {pending} = state.value
  const reason = pending === 'processing' ? t('featured.admin.status.processing')
      : pending === 'tooLong' ? t('featured.admin.status.processingTooLong')
          : pending === 'failed' ? failedReason.value
              : t('featured.admin.list.thumbnailMissing')
  return t('featured.admin.switch.disabledHint', {reason})
})

function onToggle(value: boolean | null) {
  // Stays focusable (aria-disabled instead of disabled); switching off is always allowed.
  if (!value || canSwitchOn.value) emit('toggle', Boolean(value))
}

function onDragStart(event: DragEvent) {
  const row = (event.currentTarget as HTMLElement | null)?.closest('li')
  if (row && event.dataTransfer) event.dataTransfer.setDragImage(row, 16, 16)
  emit('dragstart', event)
}
</script>

<template>
  <li
      :class="{
        'opacity-50': dragging,
        'outline-2 -outline-offset-2 outline-primary outline-dashed': dropTarget,
      }"
      :data-testid="`featured-row-${entry.id}`"
      class="relative flex list-none flex-wrap items-center gap-x-4 gap-y-3 rounded-[2px] border border-line bg-surface p-3"
      @dragleave="emit('dragleave')"
      @dragover="emit('dragover', $event)"
      @drop="emit('drop', $event)"
  >
    <span
        v-if="orderable"
        :title="t('featured.admin.reorder.dragHandle', {name})"
        aria-hidden="true"
        class="inline-flex cursor-grab text-on-surface/60 pointer-coarse:hidden"
        draggable="true"
        @dragend="emit('dragend')"
        @dragstart="onDragStart"
    >
      <v-icon icon="mdi:drag"/>
    </span>

    <div class="aspect-[4/3] w-24 flex-none overflow-hidden rounded-[2px] border border-line bg-background">
      <v-img
          v-if="entry.imageVersion"
          :src="featuredVariantUrl(entry.id, entry.imageVersion, 480)"
          alt=""
          class="h-full"
          cover
      />
      <span v-else class="flex h-full flex-col items-center justify-center gap-0.5 p-1 text-center text-[11px] leading-4 text-medium-emphasis">
        <v-icon icon="mdi:image-off-outline" size="small"/>
        {{ t('featured.admin.list.thumbnailMissing') }}
      </span>
    </div>

    <div class="min-w-0 flex-[1_1_220px]">
      <p class="text-sm font-bold">{{ name }}</p>
      <p class="text-xs text-medium-emphasis">{{ creditsText }}</p>
      <p :id="messageId" :class="state.pending === 'tooLong' || state.pending === 'failed' ? 'text-error' : ''" class="text-xs">
        {{ visibility }}
      </p>
      <p v-if="replaceFailed" class="text-xs text-error">
        {{ t('featured.admin.form.processingFailed', {reason: failedReason}) }}
      </p>
    </div>

    <div class="ms-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <div class="max-w-[260px]">
        <v-switch
            :id="`featured-switch-${entry.id}`"
            :aria-describedby="switchHelp ? `${messageId} ${helpId}` : messageId"
            :aria-disabled="!entry.active && !canSwitchOn ? 'true' : undefined"
            :label="t('featured.admin.switch.label', {name})"
            :model-value="entry.active"
            color="primary"
            density="compact"
            hide-details
            inset
            role="switch"
            @update:model-value="onToggle"
        />
        <p v-if="switchHelp" :id="helpId" class="text-xs text-medium-emphasis">{{ switchHelp }}</p>
      </div>

      <div class="flex items-center gap-1">
        <template v-if="orderable">
          <v-btn
              :id="`featured-move-up-${entry.id}`"
              :aria-label="t('featured.admin.reorder.moveUp', {name})"
              :disabled="position === 1"
              :title="t('featured.admin.reorder.moveUp', {name})"
              icon="mdi:arrow-up"
              variant="text"
              @click="emit('move', 'up')"
          />
          <v-btn
              :id="`featured-move-down-${entry.id}`"
              :aria-label="t('featured.admin.reorder.moveDown', {name})"
              :disabled="position === onHome.length"
              :title="t('featured.admin.reorder.moveDown', {name})"
              icon="mdi:arrow-down"
              variant="text"
              @click="emit('move', 'down')"
          />
        </template>
        <v-btn
            :aria-label="t('featured.admin.actions.edit', {name})"
            :title="t('featured.admin.actions.edit', {name})"
            :to="`/admin/featured/${entry.id}`"
            icon="mdi:pencil"
            variant="text"
        />
        <v-btn
            :aria-label="t('featured.admin.actions.delete', {name})"
            :title="t('featured.admin.actions.delete', {name})"
            color="error"
            icon="mdi:delete-outline"
            variant="text"
            @click="emit('delete')"
        />
      </div>
    </div>
  </li>
</template>
