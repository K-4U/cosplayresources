<script lang="ts" setup>
import {computed, onMounted, ref, useTemplateRef, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {getFeaturedActivationBlock} from '@/modules/featured/adminState'
import {FEATURED_MAX_ACTIVE} from '@/modules/featured/config'
import FeaturedCreditField from '@/modules/featured/components/FeaturedCreditField.vue'
import FeaturedDetailsFields from '@/modules/featured/components/FeaturedDetailsFields.vue'
import FeaturedErrorSummary from '@/modules/featured/components/FeaturedErrorSummary.vue'
import FeaturedLeaveDialog from '@/modules/featured/components/FeaturedLeaveDialog.vue'
import FeaturedPhotoField from '@/modules/featured/components/FeaturedPhotoField.vue'
import {useFeaturedAdmin} from '@/modules/featured/composables/useFeaturedAdmin'
import {useFeaturedForm} from '@/modules/featured/composables/useFeaturedForm'
import {useUnsavedChangesGuard} from '@/modules/featured/composables/useUnsavedChangesGuard'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import {useToastStore} from '@/stores/toast'

const props = defineProps<{
  /** The saved entry when editing (kept live by the page); absent when adding. */
  entry?: FeaturedCosplayRecord | null
}>()

const emit = defineEmits<{
  /** `uploaded`: a photo was uploaded with this save (processing continues on the server). */
  saved: [payload: { id: string; uploaded: boolean }]
}>()

const {t} = useI18n()
const toast = useToastStore()
const admin = useFeaturedAdmin()
const form = useFeaturedForm(props.entry)
const {values, file, errors, problems, photoErrorMessage} = form

const siblings = ref<FeaturedCosplayRecord[]>([])
const createdEntry = ref<FeaturedCosplayRecord | null>(null)
const saving = ref(false)
const submitted = ref(false)
const uploadPercent = ref<number | null>(null)
const uploadFailed = ref(false)
const summary = useTemplateRef<InstanceType<typeof FeaturedErrorSummary>>('summary')

const currentEntry = computed(() => props.entry ?? createdEntry.value)
const uploading = computed(() => uploadPercent.value !== null)
const {leaveDialogOpen, stay, leave} = useUnsavedChangesGuard(() => uploading.value || form.dirty.value)

const activeOthers = computed(() =>
    siblings.value.filter(sibling => sibling.active && sibling.id !== currentEntry.value?.id).length,
)
const activationBlock = computed(() => getFeaturedActivationBlock(currentEntry.value, activeOthers.value))
const canSwitchOn = computed(() => activationBlock.value === null)
const activeHelp = computed(() => {
  if (values.active) return ''
  if (activationBlock.value === 'cap') return t('featured.admin.visibility.capReached', {max: FEATURED_MAX_ACTIVE})
  return activationBlock.value === 'noPhoto' ? t('featured.admin.form.active.hint') : ''
})

function onToggleActive(value: boolean | null) {
  // Stays focusable instead of `disabled`: switching off is always allowed, switching on only when permitted.
  if (!value || canSwitchOn.value) values.active = Boolean(value)
}

// After a failed submit, keep the error list in sync while the user corrects the fields.
watch([values, file, form.fileError], () => {
  if (submitted.value) form.validate({photoRequired: !currentEntry.value})
}, {deep: true})

onMounted(async () => {
  try {
    siblings.value = await admin.listEntries()
  } catch (error) {
    admin.reportError(error, 'FeaturedForm.loadSiblings', t('featured.admin.loadFailed'))
  }
})

/** Creates the entry (new) or saves its fields (existing). Returns the entry id. */
async function saveFields(): Promise<string> {
  const input = form.toInput()
  const base = currentEntry.value
  if (!base) {
    const created = await admin.createEntry(input)
    createdEntry.value = created
    return created.id
  }
  const updated = await admin.updateEntry(base.id, input, base)
  if (!props.entry) createdEntry.value = updated
  if (values.active !== base.active) await admin.setActive(updated, values.active)
  return base.id
}

async function uploadPhoto(id: string, photo: File): Promise<boolean> {
  uploadPercent.value = 0
  try {
    await admin.uploadPhoto(id, photo, (percent) => {
      uploadPercent.value = percent
    })
    return true
  } catch (error) {
    uploadFailed.value = true
    admin.reportError(error, 'FeaturedForm.upload', t('featured.admin.toasts.uploadFailed'))
    return false
  } finally {
    uploadPercent.value = null
  }
}

async function submit() {
  if (saving.value) return
  submitted.value = true
  if (form.validate({photoRequired: !currentEntry.value}).length > 0) {
    await summary.value?.focus()
    return
  }

  saving.value = true
  uploadFailed.value = false
  try {
    const wasNew = !currentEntry.value
    let id: string
    try {
      id = await saveFields()
    } catch (error) {
      admin.reportError(error, 'FeaturedForm.save', t('featured.admin.toasts.saveFailed'))
      return
    }

    const photo = file.value
    if (photo && !(await uploadPhoto(id, photo))) return

    form.markSaved()
    toast.success(t(wasNew ? 'featured.admin.toasts.created' : 'featured.admin.toasts.saved'))
    emit('saved', {id, uploaded: Boolean(photo)})
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-8" data-testid="featured-form" novalidate @submit.prevent="submit">
    <FeaturedErrorSummary ref="summary" :problems="submitted ? problems : []"/>

    <section aria-labelledby="featured-photo-heading" class="flex flex-col gap-3">
      <h2 id="featured-photo-heading" class="text-[22px] leading-7 font-heading">{{ t('featured.admin.form.photoSection') }}</h2>
      <FeaturedPhotoField
          :disabled="saving"
          :entry="currentEntry"
          :error="photoErrorMessage || errors.photo"
          :file="file"
          :upload-failed="uploadFailed"
          :upload-percent="uploadPercent"
          @retry="submit"
          @select="form.selectFile"
      />
    </section>

    <section aria-labelledby="featured-details-heading" class="flex flex-col gap-3">
      <h2 id="featured-details-heading" class="text-[22px] leading-7 font-heading">{{ t('featured.admin.form.detailsSection') }}</h2>
      <FeaturedDetailsFields
          v-model:alt-text="values.altText"
          v-model:character="values.character"
          v-model:event="values.event"
          v-model:instagram-post-url="values.instagramPostUrl"
          v-model:year="values.year"
          :disabled="saving"
          :errors="errors"
      />
    </section>

    <section aria-labelledby="featured-credits-heading" class="flex flex-col gap-4">
      <h2 id="featured-credits-heading" class="text-[22px] leading-7 font-heading">{{ t('featured.admin.form.creditsSection') }}</h2>
      <FeaturedCreditField
          v-model="values.cosplayer"
          :disabled="saving"
          :errors="{member: errors.cosplayerMember, name: errors.cosplayerName, instagram: errors.cosplayerInstagram}"
          :title="t('featured.caption.cosplayer')"
          id-prefix="featured-cosplayer"
      />
      <FeaturedCreditField
          v-model="values.photographer"
          :disabled="saving"
          :errors="{member: errors.photographerMember, name: errors.photographerName, instagram: errors.photographerInstagram}"
          :title="t('featured.caption.photographer')"
          id-prefix="featured-photographer"
          optional
          removable
          @remove="form.removePhotographer"
      />
    </section>

    <section aria-labelledby="featured-visibility-heading" class="flex flex-col gap-2">
      <h2 id="featured-visibility-heading" class="text-[22px] leading-7 font-heading">{{ t('featured.admin.form.visibilitySection') }}</h2>
      <v-switch
          :aria-describedby="activeHelp ? 'featured-active-help' : undefined"
          :aria-disabled="!values.active && !canSwitchOn ? 'true' : undefined"
          :disabled="saving"
          :label="t('featured.admin.form.active.label')"
          :model-value="values.active"
          color="primary"
          hide-details
          inset
          role="switch"
          @update:model-value="onToggleActive"
      />
      <p v-if="activeHelp" id="featured-active-help" class="text-xs text-medium-emphasis">{{ activeHelp }}</p>
    </section>

    <div class="flex justify-end gap-3">
      <!-- "Cancel" only while there is something to cancel; a pristine or just-saved form just goes back. -->
      <v-btn :disabled="saving" to="/admin/featured" variant="tonal">
        {{ t(form.dirty.value || uploading ? 'common.cancel' : 'featured.admin.actions.backToList') }}
      </v-btn>
      <v-btn :loading="saving" color="primary" prepend-icon="mdi:content-save" type="submit">
        {{ t(saving ? 'featured.admin.actions.saving' : 'featured.admin.actions.save') }}
      </v-btn>
    </div>

    <FeaturedLeaveDialog v-model="leaveDialogOpen" :uploading="uploading" @leave="leave" @stay="stay"/>
  </form>
</template>
