<script lang="ts" setup>
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {getFeaturedEntryState} from '@/modules/featured/adminState'
import {FEATURED_ACCEPTED_MIME_TYPES} from '@/modules/featured/config'
import {FEATURED_FIELD_DOM_IDS} from '@/modules/featured/composables/useFeaturedForm'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import {featuredVariantUrl} from '@/utils/featured'

const props = defineProps<{
  /** The saved entry when editing; absent for a new entry. */
  entry?: FeaturedCosplayRecord | null
  /** The newly chosen (and already validated) file. */
  file: File | null
  /** Client-side validation error for the chosen file. */
  error?: string
  /** Upload progress in percent while the original is being uploaded, otherwise null. */
  uploadPercent: number | null
  /** The last upload attempt failed on the client: offer a retry. */
  uploadFailed?: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  select: [file: File | null]
  retry: []
}>()

const {t} = useI18n()

const inputId = FEATURED_FIELD_DOM_IDS.photo
const hintId = 'featured-photo-hint'
const errorId = 'featured-photo-error'
const accept = FEATURED_ACCEPTED_MIME_TYPES.join(',')

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 30_000)
})
onBeforeUnmount(() => clearInterval(timer))

const state = computed(() => props.entry ? getFeaturedEntryState(props.entry, now.value) : null)
// A bare "Ready" is only worth showing when the photo finished processing while this page was open (it is also the
// change a screen reader should hear); on a plain page load the current photo already says it.
const justFinished = ref(false)
watch(() => state.value?.pending, (pending, previous) => {
  if (pending === 'none' && (previous === 'processing' || previous === 'tooLong')) justFinished.value = true
  else if (pending !== 'none') justFinished.value = false
})
const describedBy = computed(() => props.error ? `${hintId} ${errorId}` : hintId)
/** A new entry cannot be saved without a photo. */
const photoRequired = computed(() => !props.entry)
const fileLabel = computed(() =>
    photoRequired.value
        ? `${t('featured.admin.form.photo.label')} ${t('featured.admin.form.requiredSuffix')}`
        : t('featured.admin.form.photo.label'),
)
const failedReason = computed(() =>
    state.value?.reason ? t(`featured.admin.reasons.${state.value.reason}`) : t('featured.admin.reasons.error'),
)

// Object URL of the chosen file for the preview; revoked as soon as the file changes or the field unmounts.
const previewUrl = ref('')
watch(() => props.file, (file, _previous, onCleanup) => {
  if (!file) {
    previewUrl.value = ''
    return
  }
  const url = URL.createObjectURL(file)
  previewUrl.value = url
  onCleanup(() => URL.revokeObjectURL(url))
}, {immediate: true})

function onChange(value: File | File[] | null | undefined) {
  emit('select', (Array.isArray(value) ? value[0] : value) ?? null)
}

function openPicker() {
  document.getElementById(inputId)?.click()
}
</script>

<template>
  <div class="d-flex flex-column ga-3">
    <div v-if="entry?.imageVersion || previewUrl" class="d-flex flex-wrap ga-4">
      <figure v-if="entry?.imageVersion" class="featured-photo-figure">
        <v-img
            :alt="entry.altText"
            :src="featuredVariantUrl(entry.id, entry.imageVersion, 480)"
            class="featured-photo-figure__image"
            width="240"
        />
        <figcaption class="text-body-small text-medium-emphasis mt-1">
          {{ t('featured.admin.form.photo.currentPhoto') }}
        </figcaption>
      </figure>
      <figure v-if="previewUrl" class="featured-photo-figure">
        <img :alt="t('featured.admin.form.photo.previewAlt')" :src="previewUrl" class="featured-photo-figure__image"/>
      </figure>
    </div>

    <v-file-input
        :id="inputId"
        :accept="accept"
        :aria-describedby="describedBy"
        :aria-required="photoRequired ? 'true' : undefined"
        :disabled="disabled"
        :error="Boolean(error)"
        :label="fileLabel"
        :model-value="file"
        clearable
        hide-details
        prepend-icon=""
        prepend-inner-icon="mdi:image-plus"
        show-size
        variant="outlined"
        @update:model-value="onChange"
    />

    <div :id="hintId" class="text-body-small text-medium-emphasis">
      <p>{{ t('featured.admin.form.photo.hint') }}</p>
      <p>{{ t('featured.admin.form.photo.privacy') }}</p>
      <p v-if="entry?.imageVersion">{{ t('featured.admin.form.photo.replaceHint') }}</p>
    </div>

    <div v-if="error" :id="errorId" class="text-error text-body-small" role="alert">{{ error }}</div>

    <v-alert v-if="uploadFailed" class="tactile-card" role="alert" type="error" variant="tonal">
      <p>{{ t('featured.admin.form.uploadFailed') }}</p>
      <v-btn class="mt-2" prepend-icon="mdi:refresh" variant="tonal" @click="emit('retry')">
        {{ t('featured.admin.actions.retry') }}
      </v-btn>
    </v-alert>

    <!-- One polite status region that only changes on a stage change (Uploading, Processing, Ready). The percentage
         and the progress bar are hidden from assistive technology, so they are not announced on every tick. -->
    <div class="featured-photo-stage" data-testid="featured-photo-stage" role="status">
      <template v-if="uploadPercent !== null">
        <v-progress-linear :model-value="uploadPercent" aria-hidden="true" color="primary" height="8"/>
        <p class="text-body-small mt-1">
          <span class="sr-only">{{ t('featured.admin.status.uploading') }}</span>
          <span aria-hidden="true">{{ t('featured.admin.form.stages.uploading', {percent: uploadPercent}) }}</span>
        </p>
      </template>
      <template v-else-if="state?.pending === 'processing' || state?.pending === 'tooLong'">
        <v-progress-linear aria-hidden="true" color="primary" height="8" indeterminate/>
        <p class="text-body-small mt-1">
          {{ t(state.pending === 'tooLong' ? 'featured.admin.status.processingTooLong' : 'featured.admin.form.stages.processing') }}
        </p>
      </template>
      <p
          v-else-if="state?.hasPhoto && state.pending === 'none' && (!entry?.active || justFinished)"
          class="text-body-small text-success"
      >
        {{ t(entry?.active ? 'featured.admin.form.stages.ready' : 'featured.admin.form.stages.readyNext') }}
      </p>
    </div>

    <v-alert v-if="state?.pending === 'failed'" class="tactile-card" role="alert" type="error" variant="tonal">
      <p>{{ t('featured.admin.form.processingFailed', {reason: failedReason}) }}</p>
      <v-btn class="mt-2" prepend-icon="mdi:image-plus" variant="tonal" @click="openPicker">
        {{ t('featured.admin.actions.replacePhoto') }}
      </v-btn>
    </v-alert>
  </div>
</template>

<style scoped>
.featured-photo-figure {
  margin: 0;
}

.featured-photo-figure__image {
  display: block;
  max-width: 240px;
  max-height: 180px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sharp);
  object-fit: contain;
  background: var(--color-surface);
}
</style>
