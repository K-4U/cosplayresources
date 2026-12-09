<script lang="ts" setup>
definePage({meta: {titleKey: 'drafts.my.title', requiresAuth: true}})
import {computed} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import DraftList from '@/drafts/components/DraftList.vue'
import {getDraftTypes} from '@/drafts/registry'
import {useDraftRows} from '@/drafts/useDraftRows'
import {useAuth} from '@/modules/users/composables/useAuth'
import {usePageActions} from '@/composables/usePageActions'

const {t} = useI18n()
const {user} = useAuth()
const router = useRouter()

// Every draftable kind (tips, stores, news, ...) shows up here on its own: a module only has to register its draft type.
const {rows, loading, loadError} = useDraftRows({
  types: getDraftTypes(),
  ownerId: () => user.value?.userId,
  includeOffline: true,
})

// One "Open <title>" per draft, found by typing: a long list of drafts must not fill the dialog's empty state.
usePageActions(() => rows.value.map((item) => ({
  id: `draft.open.${item.type.entityType}.${item.entityId}`,
  metricId: 'draft.open',
  labelKey: 'actions.open.draft',
  labelParams: () => ({title: item.type.titleOf(item.payload) || t('drafts.untitled')}),
  icon: item.type.icon,
  searchOnly: true,
  run: () => router.push(item.type.editPath(item.entityId)),
})))

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('drafts.my.title'), disabled: true},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <header class="mb-6">
      <PageTitle :title="t('drafts.my.title')"/>
      <p class="m-0 mt-1 text-sm text-medium-emphasis">{{ t('drafts.my.subtitle') }}</p>
    </header>

    <div v-if="loading" class="flex min-h-60 items-center justify-center">
      <v-progress-circular color="primary" indeterminate size="48"/>
    </div>

    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ t('drafts.my.loadFailed') }}</v-alert>

    <DraftList v-else-if="rows.length" :items="rows"/>

    <div v-else class="paper flex flex-col items-center gap-2 p-10 text-center">
      <v-icon color="medium-emphasis" size="40">mdi:file-document-edit-outline</v-icon>
      <p class="m-0 text-base font-bold">{{ t('drafts.my.empty.label') }}</p>
      <p class="m-0 text-sm text-medium-emphasis">{{ t('drafts.my.empty.text') }}</p>
    </div>
  </v-container>
</template>
