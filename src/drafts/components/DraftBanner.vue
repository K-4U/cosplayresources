<script lang="ts" setup>
import {subject} from '@casl/ability'
import {useAbility} from '@casl/vue'
import {computed, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute, useRouter} from 'vue-router'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import {useData} from '@/composables/useData'
import type {AppAbility} from '@/plugins/ability'
import {captureHandledError} from '@/plugins/sentry'
import {useToastStore} from '@/stores/toast'
import {DRAFT_PREVIEW_QUERY} from '../loadDraftPreview'
import {useDraftDeps} from '../useDraftDeps'
import type {DraftRow, DraftType} from '../types'

const props = defineProps<{
  type: DraftType
  entityId: string
  /** Author of the item, so the CASL check can tell the owner from everyone else. */
  owner?: string | null
  /** False when the item was taken offline: visitors see nothing, so there is no "published version" to compare with. */
  published?: boolean
}>()

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const client = useData()
const deps = useDraftDeps()
const toast = useToastStore()
const route = useRoute()
const router = useRouter()

const row = ref<DraftRow | null>(null)
const discarding = ref(false)

const hasDraft = computed(() => !!row.value)
/** The page is showing the draft's version (`?draft=1`), not the published one. */
const previewing = computed(() => DRAFT_PREVIEW_QUERY in route.query)
const neverPublished = computed(() => row.value?.isNew === true)

/** May this person edit the item? Reactive: permissions can arrive after the page has rendered (a fresh load). */
const canEdit = computed(() => can('update', subject(props.type.subject, {owner: props.owner ?? undefined}) as any))

/** Visitors never see this and never even ask: the Draft model is private, so only editors can read it. */
async function check() {
  row.value = null
  if (!canEdit.value) return
  try {
    const {data} = await (client.models as any).Draft.get(
        {entityType: props.type.entityType, entityId: props.entityId}
    )
    // Publish and Discard soft-delete the row: such a draft counts as absent.
    row.value = data && !data.deletedAt ? data : null
  } catch (error) {
    captureHandledError(error, {context: 'DraftBanner.check'})
  }
}

async function discard() {
  discarding.value = true
  try {
    const entity = await props.type.createEntity(deps)
    if (await entity.load(props.entityId) === 'ready') await entity.discard()
    const wasNew = neverPublished.value
    row.value = null
    toast.success(t('drafts.discarded'))
    // The draft is gone: a never-published item has no page left, a published one goes back to its published version.
    if (wasNew) await router.push('/drafts')
    else if (previewing.value) await router.replace({query: {...route.query, [DRAFT_PREVIEW_QUERY]: undefined}})
  } catch (error) {
    captureHandledError(error, {context: 'DraftBanner.discard'})
    toast.error(t('drafts.discard.failed'))
  } finally {
    discarding.value = false
  }
}

onMounted(check)
watch(() => [props.entityId, props.owner, canEdit.value], check)
</script>

<template>
  <!-- Detail page, editors only: says which version is on screen and offers the other one. -->
  <div
      v-if="hasDraft"
      class="paper mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 border-dashed border-warning/55! bg-warning/6 p-4"
      role="status"
  >
    <p class="m-0 min-w-0 flex-1 text-sm">
      <template v-if="!previewing">{{ published === false ? t('drafts.banner.unpublished') : t('drafts.banner.text') }}</template>
      <template v-else-if="neverPublished">{{ t('drafts.preview.banner.new') }}</template>
      <template v-else-if="published === false">{{ t('drafts.preview.banner.unpublished') }}</template>
      <template v-else>{{ t('drafts.preview.banner.label') }}</template>
    </p>

    <div class="flex flex-wrap items-center gap-2">
      <v-btn
          v-if="!previewing"
          :to="{query: {...route.query, [DRAFT_PREVIEW_QUERY]: '1'}}"
          prepend-icon="mdi:file-eye-outline"
          size="small"
      >
        {{ t('drafts.showDraft') }}
      </v-btn>
      <v-btn
          v-else-if="!neverPublished && published !== false"
          :to="{query: {...route.query, [DRAFT_PREVIEW_QUERY]: undefined}}"
          prepend-icon="mdi:eye-outline"
          size="small"
      >
        {{ t('drafts.viewPublished') }}
      </v-btn>
      <v-btn :to="type.editPath(entityId)" color="primary" prepend-icon="mdi:pencil-outline" size="small">
        {{ t('drafts.continueEditing') }}
      </v-btn>
      <ConfirmDialog
          :confirm-label="neverPublished ? t('drafts.discard.draft.label') : t('drafts.discard.changes.label')"
          :loading="discarding"
          :message="neverPublished ? t('drafts.discard.draft.confirm') : t('drafts.discard.changes.confirm')"
          @confirm="discard"
      >
        <template #activator="{props: activator}">
          <v-btn prepend-icon="mdi:undo-variant" size="small" v-bind="activator">
            {{ neverPublished ? t('drafts.discard.draft.label') : t('drafts.discard.changes.label') }}
          </v-btn>
        </template>
      </ConfirmDialog>
    </div>
  </div>
</template>
