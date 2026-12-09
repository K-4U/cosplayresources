<script lang="ts" setup>
definePage({
  meta: {
    titleKey: 'pageTitles.admin.featured.label',
    action: 'admin',
    subject: 'Featured',
    adminCard: {
      icon: 'mdi:star-circle-outline',
      title: 'Featured Cosplay',
      description: 'Choose which cosplay photos appear on the home page.',
    },
  },
})
import {nextTick, useTemplateRef} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import FeaturedAdminSection from '@/modules/featured/components/FeaturedAdminSection.vue'
import FeaturedDeleteDialog from '@/modules/featured/components/FeaturedDeleteDialog.vue'
import {FEATURED_MAX_ACTIVE} from '@/modules/featured/config'
import {useFeaturedList} from '@/modules/featured/composables/useFeaturedList'

const {t} = useI18n()
const router = useRouter()

usePageActions(() => [
  {id: 'list.add', labelKey: 'featured.admin.add.photo', icon: 'mdi:plus', run: () => router.push('/admin/featured/add')},
])
const list = useFeaturedList()
const {entries, onHome, notShown, loading, loadFailed, announcement} = list

const heading = useTemplateRef<HTMLElement>('heading')
let deleteTrigger: HTMLElement | null = null

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.featured.breadcrumb'), disabled: true},
]

function askDelete(entry: Parameters<typeof list.askDelete>[0]) {
  deleteTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  list.askDelete(entry)
}

async function confirmDelete() {
  if (!(await list.confirmDelete())) return
  // The row is gone: move focus to the page heading so keyboard users keep their place.
  await nextTick()
  heading.value?.focus()
}

/** "Deactivate instead": the row moves to "Not shown", so focus its (new) switch once the dialog has closed. */
async function deactivateInstead() {
  const id = list.deleteTarget.value?.id
  if (!(await list.deactivateInstead()) || !id) return
  await nextTick()
  setTimeout(() => document.getElementById(`featured-switch-${id}`)?.focus(), 0)
}

function cancelDelete() {
  list.closeDelete()
  setTimeout(() => deleteTrigger?.focus(), 0)
}
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="flex items-center justify-between flex-wrap gap-3 mb-2">
      <h1 ref="heading" class="text-[28px] leading-9 font-heading font-black" tabindex="-1">{{ t('admin.featured.title') }}</h1>
      <v-btn color="primary" prepend-icon="mdi:plus" to="/admin/featured/add">
        {{ t('featured.admin.add.photo') }}
      </v-btn>
    </div>
    <p class="text-sm text-medium-emphasis mb-6">{{ t('featured.admin.help') }}</p>

    <div v-if="loading" class="flex min-h-[240px] items-center justify-center">
      <v-progress-circular :aria-label="t('featured.loading')" :size="48" color="primary" indeterminate role="progressbar"/>
    </div>

    <v-alert v-else-if="loadFailed" class="relative paper" role="alert" type="error" variant="tonal">
      <p>{{ t('featured.admin.loadFailed') }}</p>
      <v-btn class="mt-2" data-testid="featured-retry-load" prepend-icon="mdi:refresh" @click="list.retryLoad()">
        {{ t('featured.admin.actions.tryAgain') }}
      </v-btn>
    </v-alert>

    <v-empty-state
        v-else-if="entries.length === 0"
        :text="t('featured.admin.empty.text')"
        :title="t('featured.admin.empty.title')"
        icon="mdi:star-circle-outline"
    >
      <template #actions>
        <v-btn color="primary" prepend-icon="mdi:plus" to="/admin/featured/add">
          {{ t('featured.admin.empty.action') }}
        </v-btn>
      </template>
    </v-empty-state>

    <div v-else class="flex flex-col gap-8">
      <FeaturedAdminSection
          :all-entries="entries"
          :empty-text="t('featured.admin.list.on.home.empty')"
          :entries="onHome"
          :title="t('featured.admin.list.on.home.title', {count: onHome.length, max: FEATURED_MAX_ACTIVE})"
          heading-id="featured-on-home"
          orderable
          @delete="askDelete"
          @move="list.move"
          @reorder="list.reorder"
          @toggle="list.setActive"
      />
      <FeaturedAdminSection
          :all-entries="entries"
          :empty-text="t('featured.admin.list.not.shown.empty')"
          :entries="notShown"
          :title="t('featured.admin.list.not.shown.title', {count: notShown.length})"
          heading-id="featured-not-shown"
          @delete="askDelete"
          @toggle="list.setActive"
      />
    </div>

    <div aria-atomic="true" aria-live="polite" class="sr-only" data-testid="featured-live-region" role="status">
      {{ announcement }}
    </div>

    <FeaturedDeleteDialog
        :entry="list.deleteTarget.value"
        :error="list.deleteError.value"
        :loading="list.deleting.value"
        :model-value="list.deleteDialogOpen.value"
        @cancel="cancelDelete"
        @confirm="confirmDelete"
        @deactivate="deactivateInstead"
    />
  </v-container>
</template>
