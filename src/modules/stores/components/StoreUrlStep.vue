<script lang="ts" setup>
import {useTemplateRef} from 'vue'
import {useI18n} from 'vue-i18n'
import EditorSection from '@/components/ui/EditorSection.vue'

defineProps<{
  /** Validation message for the address. */
  error?: string
  loading: boolean
  /** The lookup found nothing: offers to continue without the fetched details. */
  unreachable: boolean
}>()

const emit = defineEmits<{ lookup: []; continue: []; noWebsite: [] }>()

const url = defineModel<string>('url', {required: true})
const {t} = useI18n()
const field = useTemplateRef<{ focus?: () => void }>('field')

defineExpose({focus: () => field.value?.focus?.()})
</script>

<template>
  <EditorSection :title="t('stores.step.url.label')" icon="mdi:web" tape-seed="store-add-url">
    <p class="m-0 mb-5 text-sm text-medium-emphasis">{{ t('stores.step.url.hint') }}</p>

    <v-text-field
        ref="field"
        v-model="url"
        :error-messages="error"
        :label="t('stores.field.url')"
        :placeholder="t('stores.url.placeholder')"
        clearable
        hide-details="auto"
        prepend-inner-icon="mdi:web"
        variant="outlined"
        @keydown.enter.prevent="unreachable ? emit('continue') : emit('lookup')"
    />

    <v-alert v-if="unreachable" :title="t('stores.url.unreachable.title')" class="mt-4" type="warning" variant="tonal">
      {{ t('stores.url.unreachable.text') }}
      <div class="mt-3">
        <v-btn append-icon="mdi:arrow-right" color="warning" size="small" @click="emit('continue')">{{ t('stores.continueAnyway') }}</v-btn>
      </div>
    </v-alert>

    <p class="m-0 mt-5 text-sm text-medium-emphasis">
      <button
          class="cursor-pointer border-none bg-transparent p-0 font-medium text-primary underline underline-offset-2"
          type="button"
          @click="emit('noWebsite')"
      >{{ t('stores.no.website.link') }}</button>
    </p>

    <div class="mt-6 flex items-center justify-between gap-3">
      <v-btn prepend-icon="mdi:close" to="/stores">{{ t('common.cancel') }}</v-btn>
      <v-btn :loading="loading" color="primary" prepend-icon="mdi:magnify" @click="emit('lookup')">
        {{ t('stores.fetchInfo') }}
      </v-btn>
    </div>
  </EditorSection>
</template>
