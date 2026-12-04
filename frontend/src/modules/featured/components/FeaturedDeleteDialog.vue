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
    <v-card v-if="entry" class="" data-testid="featured-delete-dialog">
      <v-card-title class="p-6 pb-2">
        <h2 id="featured-delete-title" class="text-[22px] leading-7 font-heading">{{ t('featured.admin.delete.title') }}</h2>
      </v-card-title>
      <v-card-text class="px-6 flex flex-col gap-4">
        <div class="flex items-center gap-4">
          <v-img
              v-if="entry.imageVersion"
              :src="featuredVariantUrl(entry.id, entry.imageVersion, 480)"
              alt=""
              class="aspect-[4/3] flex-none rounded-[2px] border border-line"
              cover
              width="96"
          />
          <p class="text-base font-bold">{{ name }}</p>
        </div>
        <p class="text-base">{{ t('featured.admin.delete.text') }}</p>
        <p v-if="entry.active" class="text-sm font-medium">{{ t('featured.admin.delete.onHome') }}</p>
        <v-alert v-if="error" class="relative paper" role="alert" type="error" variant="tonal">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions class="p-4 gap-2 flex-wrap justify-end">
        <v-btn prepend-icon="mdi:close" :disabled="loading" @click="emit('cancel')">{{ t('common.cancel') }}</v-btn>
        <v-btn prepend-icon="mdi:eye-off-outline" v-if="entry.active" :disabled="loading" @click="emit('deactivate')">
          {{ t('featured.admin.actions.deactivateInstead') }}
        </v-btn>
        <v-btn prepend-icon="mdi:delete-outline" :loading="loading" color="error" @click="emit('confirm')">
          {{ t('featured.admin.delete.confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
