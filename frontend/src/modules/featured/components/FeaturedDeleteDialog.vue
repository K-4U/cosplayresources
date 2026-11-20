<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {featuredEntryName} from '@/modules/featured/adminState'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import {featuredVariantUrl} from '@/utils/featured'

const props = defineProps<{
  entry: FeaturedCosplayRecord | null
  /** The delete (or deactivate) request is running. */
  loading?: boolean
  /** Failure of the last attempt; the dialog stays open and shows it. */
  error?: string
}>()

const open = defineModel<boolean>({required: true})
const emit = defineEmits<{
  confirm: []
  deactivate: []
  cancel: []
}>()

const {t} = useI18n()
const name = computed(() => props.entry ? featuredEntryName(props.entry, t('featured.admin.untitled')) : '')

function onModelUpdate(value: boolean) {
  if (value) return
  if (!props.loading) emit('cancel')
}
</script>

<template>
  <v-dialog
      :model-value="open"
      :persistent="loading"
      aria-labelledby="featured-delete-title"
      max-width="520"
      @update:model-value="onModelUpdate"
  >
    <v-card v-if="entry" class="tactile-card" data-testid="featured-delete-dialog" elevation="0">
      <v-card-title class="pa-6 pb-2">
        <h2 id="featured-delete-title" class="text-title-large">{{ t('featured.admin.delete.title') }}</h2>
      </v-card-title>
      <v-card-text class="px-6 d-flex flex-column ga-4">
        <div class="d-flex align-center ga-4">
          <v-img
              v-if="entry.imageVersion"
              :src="featuredVariantUrl(entry.id, entry.imageVersion, 480)"
              alt=""
              class="featured-delete__thumb flex-none"
              cover
              width="96"
          />
          <p class="text-title-medium font-weight-bold">{{ name }}</p>
        </div>
        <p class="text-body-large">{{ t('featured.admin.delete.text') }}</p>
        <p v-if="entry.active" class="text-body-medium font-weight-medium">{{ t('featured.admin.delete.onHome') }}</p>
        <v-alert v-if="error" class="tactile-card" role="alert" type="error" variant="tonal">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions class="pa-4 ga-2 flex-wrap justify-end">
        <v-btn :disabled="loading" variant="text" @click="emit('cancel')">{{ t('common.cancel') }}</v-btn>
        <v-btn v-if="entry.active" :disabled="loading" variant="tonal" @click="emit('deactivate')">
          {{ t('featured.admin.actions.deactivateInstead') }}
        </v-btn>
        <v-btn :loading="loading" color="error" variant="tonal" @click="emit('confirm')">
          {{ t('featured.admin.delete.confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.featured-delete__thumb {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sharp);
  aspect-ratio: 4 / 3;
}
</style>
