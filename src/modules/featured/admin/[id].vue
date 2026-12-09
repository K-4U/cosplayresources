<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.admin.featured.edit', action: 'admin', subject: 'Featured'}})
import {nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {usePageActions} from '@/composables/usePageActions'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {isFeaturedAwaitingServer} from '@/modules/featured/adminState'
import FeaturedForm from '@/modules/featured/components/FeaturedForm.vue'
import {startFeaturedPolling, useFeaturedAdmin} from '@/modules/featured/composables/useFeaturedAdmin'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'

const {t} = useI18n()
const route = useRoute()
const router = useRouter()

usePageActions(() => [
  {id: 'list.back', labelKey: 'featured.admin.actions.backToList', icon: 'mdi:arrow-left', run: () => router.push('/admin/featured')},
])
const admin = useFeaturedAdmin()
const entryId = (route.params as { id: string }).id

const entry = ref<FeaturedCosplayRecord | null>(null)
const loading = ref(true)
/** The entry does not exist (any more). */
const notFound = ref(false)
/** Loading failed (network, permissions): the entry may well exist. */
const loadFailed = ref(false)
const heading = useTemplateRef<HTMLElement>('heading')

let stopObserving: (() => void) | null = null
let stopPolling: (() => void) | null = null

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.featured.breadcrumb'), to: '/admin/featured'},
  {title: t('featured.admin.editTitle'), disabled: true},
]

async function load() {
  loading.value = true
  notFound.value = false
  loadFailed.value = false
  try {
    entry.value = await admin.getEntry(entryId)
    notFound.value = entry.value === null
  } catch (error) {
    admin.reportError(error, 'FeaturedEdit.load', t('featured.admin.loadFailed'))
    loadFailed.value = true
  } finally {
    loading.value = false
  }
  // New page (also right after "Add"): put keyboard and screen reader focus on the page heading.
  await nextTick()
  heading.value?.focus()
  if (!entry.value) return

  // Saves from this browser arrive through the subscription; the resize Lambda writes to DynamoDB directly
  // (no subscription event), so poll while a photo is processing to flip the status to Ready.
  stopObserving = admin.observeEntries(
      (items) => {
        const live = items.find(item => item.id === entryId)
        if (live) entry.value = live
      },
      error => admin.reportError(error, 'FeaturedEdit.observe', t('featured.admin.loadFailed')),
      entryId,
  )
  stopPolling = startFeaturedPolling(
      () => entry.value !== null && isFeaturedAwaitingServer(entry.value),
      async () => {
        const fresh = await admin.getEntry(entryId)
        if (fresh) entry.value = fresh
      },
  )
}

function onSaved({uploaded}: { uploaded: boolean }) {
  // A new photo keeps processing on the server: stay here to follow it. Otherwise return to the list.
  if (!uploaded) void router.push('/admin/featured')
}

onMounted(load)
onBeforeUnmount(() => {
  stopObserving?.()
  stopPolling?.()
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="loading" class="flex min-h-[240px] items-center justify-center">
      <v-progress-circular :aria-label="t('featured.loading')" :size="48" color="primary" indeterminate role="progressbar"/>
    </div>

    <v-row v-else-if="entry" justify="center">
      <v-col cols="12" lg="8" md="10">
        <v-card class="">
          <v-card-title class="p-6 pb-2">
            <h1 ref="heading" class="text-[28px] leading-9 font-heading" tabindex="-1">{{ t('featured.admin.editTitle') }}</h1>
          </v-card-title>
          <v-card-text class="p-6 pt-4">
            <FeaturedForm :entry="entry" @saved="onSaved"/>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <div v-else-if="notFound" class="flex flex-col items-start gap-3" data-testid="featured-not-found">
      <h1 ref="heading" class="text-[28px] leading-9 font-heading" tabindex="-1">{{ t('featured.admin.notFound.title') }}</h1>
      <p class="text-base">{{ t('featured.admin.notFound.text') }}</p>
      <v-btn prepend-icon="mdi:arrow-left" color="primary" to="/admin/featured">{{ t('featured.admin.actions.backToList') }}</v-btn>
    </div>

    <div v-else-if="loadFailed" class="flex flex-col items-start gap-3" data-testid="featured-load-failed">
      <h1 ref="heading" class="text-[28px] leading-9 font-heading" tabindex="-1">{{ t('featured.admin.editTitle') }}</h1>
      <v-alert class="relative paper" role="alert" type="error" variant="tonal">
        <p>{{ t('featured.admin.loadFailed') }}</p>
        <v-btn class="mt-2" data-testid="featured-retry-load" prepend-icon="mdi:refresh" @click="load">
          {{ t('featured.admin.actions.tryAgain') }}
        </v-btn>
      </v-alert>
      <v-btn prepend-icon="mdi:arrow-left" to="/admin/featured">{{ t('featured.admin.actions.backToList') }}</v-btn>
    </div>
  </v-container>
</template>
