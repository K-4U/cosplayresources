<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {FEATURED_FIELD_DOM_IDS} from '@/modules/featured/composables/useFeaturedForm'
import type {FeaturedFieldId} from '@/modules/featured/composables/useFeaturedForm'

defineProps<{
  errors: Partial<Record<FeaturedFieldId, string>>
  disabled?: boolean
}>()

const altText = defineModel<string>('altText', {required: true})
const character = defineModel<string>('character', {required: true})
const event = defineModel<string>('event', {required: true})
const year = defineModel<string>('year', {required: true})
const instagramPostUrl = defineModel<string>('instagramPostUrl', {required: true})

const {t} = useI18n()
</script>

<template>
  <div class="flex flex-col gap-4">
    <v-textarea
        :id="FEATURED_FIELD_DOM_IDS.altText"
        v-model="altText"
        :disabled="disabled"
        aria-required="true"
        :error-messages="errors.altText"
        :hint="t('featured.admin.form.altText.hint')"
        :label="`${t('featured.admin.form.altText.label')} ${t('featured.admin.form.requiredSuffix')}`"
        auto-grow
        persistent-hint
        rows="2"
        variant="outlined"
    />

    <v-row density="compact">
      <v-col cols="12" md="6">
        <v-text-field
            v-model="character"
            :disabled="disabled"
            :hint="t('featured.admin.form.character.hint')"
            :label="t('featured.admin.form.character.label')"
            autocomplete="off"
            persistent-hint
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="6">
        <v-text-field
            v-model="event"
            :disabled="disabled"
            :hint="t('featured.admin.form.event.hint')"
            :label="t('featured.admin.form.event.label')"
            autocomplete="off"
            persistent-hint
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="4">
        <v-text-field
            :id="FEATURED_FIELD_DOM_IDS.year"
            v-model="year"
            :disabled="disabled"
            :error-messages="errors.year"
            :hint="t('featured.admin.form.year.hint')"
            :label="t('featured.admin.form.year.label')"
            autocomplete="off"
            inputmode="numeric"
            maxlength="4"
            persistent-hint
            variant="outlined"
        />
      </v-col>
      <v-col cols="12" md="8">
        <v-text-field
            :id="FEATURED_FIELD_DOM_IDS.instagramPostUrl"
            v-model="instagramPostUrl"
            :disabled="disabled"
            :error-messages="errors.instagramPostUrl"
            :hint="t('featured.admin.form.instagramPostUrl.hint')"
            :label="t('featured.admin.form.instagramPostUrl.label')"
            autocomplete="off"
            inputmode="url"
            persistent-hint
            variant="outlined"
        />
      </v-col>
    </v-row>
  </div>
</template>
