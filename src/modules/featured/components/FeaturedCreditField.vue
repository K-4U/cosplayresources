<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '@amplify/data/resource'
import {useProfileCache} from '@/composables/useProfileCache'
import UserAvatar from '@/modules/users/components/UserAvatar.vue'
import FeaturedMemberPicker from '@/modules/featured/components/FeaturedMemberPicker.vue'
import type {CreditDraft, CreditMode} from '@/modules/featured/composables/useFeaturedForm'
import {creditDraftHasValues} from '@/modules/featured/composables/useFeaturedForm'
import {normalizeInstagramHandle} from '@/utils/featured'
import {parseSocialLinks} from '@/utils/socialLinks'

const props = defineProps<{
  /** Visible legend, e.g. "Cosplayer". */
  title: string
  /** Prefix of the DOM ids, e.g. "featured-cosplayer". */
  idPrefix: string
  optional?: boolean
  /** Shows a "Remove photographer" button while the credit holds a value. */
  removable?: boolean
  errors?: { member?: string; name?: string; instagram?: string }
  disabled?: boolean
}>()

const draft = defineModel<CreditDraft>({required: true})
const emit = defineEmits<{ remove: [] }>()

const {t} = useI18n()
const {profile} = useProfileCache(() => draft.value.userId)

const patch = (changes: Partial<CreditDraft>) => {
  draft.value = {...draft.value, ...changes}
}

/** Label plus the "(required)" suffix; the optional photographer's fields get no suffix. */
const withRequired = (label: string) => (props.optional ? label : `${label} ${t('featured.admin.form.requiredSuffix')}`)

const memberName = computed(() =>
    draft.value.memberName || profile.value?.nickname?.trim() || profile.value?.username || '',
)
const profileHandle = computed(() => normalizeInstagramHandle(parseSocialLinks(profile.value?.socialLinks).instagram))
const overrideHandle = computed(() => normalizeInstagramHandle(draft.value.memberInstagram))
const instagramSummary = computed(() => {
  if (overrideHandle.value) return t('featured.admin.form.credit.instagram.display', {handle: overrideHandle.value})
  if (profileHandle.value) return t('featured.admin.form.credit.instagram.fromProfile', {handle: profileHandle.value})
  return t('featured.admin.form.credit.member.noInstagram')
})

function onPick(picked: Schema['Profile']['type'] | null) {
  patch({
    userId: picked?.userId ?? '',
    memberName: picked ? picked.nickname?.trim() || picked.username || '' : '',
  })
}
</script>

<template>
  <fieldset :data-testid="`${idPrefix}-credit`" class="featured-credit tactile-card pa-4" :disabled="disabled">
    <legend class="text-title-medium px-2">
      {{ title }}
      <span v-if="optional" class="text-body-small text-medium-emphasis">({{ t('featured.admin.form.credit.optional') }})</span>
    </legend>

    <v-radio-group
        :label="t('featured.admin.form.credit.mode.label')"
        :model-value="draft.mode"
        density="comfortable"
        hide-details
        inline
        @update:model-value="(mode: CreditMode | null) => mode && patch({mode})"
    >
      <v-radio :label="t('featured.admin.form.credit.mode.member')" value="member"/>
      <v-radio :label="t('featured.admin.form.credit.mode.notMember')" value="free"/>
    </v-radio-group>

    <div v-if="draft.mode === 'member'" class="d-flex flex-column ga-3 mt-3">
      <FeaturedMemberPicker
          :id="`${idPrefix}-member`"
          :error="errors?.member"
          :label="withRequired(t('featured.admin.form.credit.member.label'))"
          :name="draft.memberName"
          :required="!optional"
          :user-id="draft.userId"
          @pick="onPick"
      />
      <div v-if="draft.userId" class="d-flex align-center ga-3 featured-credit__preview">
        <UserAvatar :size="40" :user-id="draft.userId"/>
        <div>
          <div class="text-body-medium font-weight-medium">
            {{ t('featured.admin.form.credit.member.preview', {name: memberName}) }}
          </div>
          <div class="text-body-small text-medium-emphasis">{{ instagramSummary }}</div>
        </div>
      </div>
      <v-text-field
          v-if="draft.userId"
          :id="`${idPrefix}-instagram`"
          :error-messages="errors?.instagram"
          :hint="t('featured.admin.form.credit.instagram.overrideHint')"
          :label="t('featured.admin.form.credit.instagram.label')"
          :model-value="draft.memberInstagram"
          autocomplete="off"
          persistent-hint
          prefix="instagram.com/"
          variant="outlined"
          @update:model-value="(value: string) => patch({memberInstagram: value ?? ''})"
      />
    </div>

    <div v-else class="d-flex flex-column ga-3 mt-3">
      <v-text-field
          :id="`${idPrefix}-name`"
          :aria-required="optional ? undefined : 'true'"
          :error-messages="errors?.name"
          :label="withRequired(t('featured.admin.form.credit.name.label'))"
          :model-value="draft.name"
          autocomplete="off"
          variant="outlined"
          @update:model-value="(value: string) => patch({name: value ?? ''})"
      />
      <v-text-field
          :id="`${idPrefix}-instagram`"
          :error-messages="errors?.instagram"
          :hint="t('featured.admin.form.credit.instagram.hint')"
          :label="t('featured.admin.form.credit.instagram.label')"
          :model-value="draft.instagram"
          autocomplete="off"
          persistent-hint
          prefix="instagram.com/"
          variant="outlined"
          @update:model-value="(value: string) => patch({instagram: value ?? ''})"
      />
    </div>

    <v-btn
        v-if="props.removable && creditDraftHasValues(draft)"
        class="mt-3"
        prepend-icon="mdi:close"
        variant="text"
        @click="emit('remove')"
    >
      {{ t('featured.admin.form.credit.remove') }}
    </v-btn>
  </fieldset>
</template>

<style scoped>
.featured-credit {
  min-inline-size: 0;
}
</style>
