<script setup lang="ts">
definePage({meta: {requiresAuth: true}})
import {computed, onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {Action, AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {MODULES} from '@/modules'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import {useFeedbackQueue} from '@/modules/feedback/composables/useFeedbackQueue'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const router = useRouter()

// Everything waiting for a moderator (reports, suggested edits, suggested shops): one number, on the card that leads to the queue.
const feedbackQueue = useFeedbackQueue()
const badges = computed<Record<string, number>>(() => ({'/admin/feedback': feedbackQueue.pendingCount.value}))
onMounted(() => {
  if (can('review', 'Feedback')) void feedbackQueue.load()
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
])

const sections = computed(() => {
  const permitted = router.getRoutes()
      .filter(r => r.path.startsWith('/admin/') && r.meta.adminCard && r.meta.subject)
      .filter(r => can((r.meta.action ?? 'admin') as Action, r.meta.subject as Subject))

  const grouped = new Map<string, typeof permitted>()
  for (const route of permitted) {
    const key = route.meta.subject as string
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(route)
  }

  return (MODULES as readonly AppModule[])
      .filter(mod => grouped.has(mod.key))
      .map(mod => ({
        key: mod.slug,
        icon: mod.icon ?? 'mdi:cog',
        label: mod.i18nKey ? t(mod.i18nKey) : mod.slug,
        items: grouped.get(mod.key)!.map(r => ({
          icon: r.meta.adminCard!.icon,
          title: r.meta.adminCard!.title,
          description: r.meta.adminCard!.description,
          to: r.path,
          badge: badges.value[r.path] ?? 0,
        })),
      }))
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-6">{{ t('admin.title') }}</h1>

    <template v-for="section in sections" :key="section.key">
      <div class="flex items-center gap-2 mt-6 mb-3">
        <v-icon :icon="section.icon" color="medium-emphasis" size="small"/>
        <span class="text-[11px] leading-4 text-medium-emphasis font-bold">{{ section.label }}</span>
      </div>
      <v-divider class="mb-4"/>
      <v-row class="mb-2">
        <v-col v-for="item in section.items" :key="item.to" cols="12" md="4">
          <v-card
              :prepend-icon="item.icon"
              :title="item.title"
              :to="item.to"
              class="h-full"
          >
            <template v-if="item.badge" #append>
              <v-chip color="warning" size="small" variant="tonal">{{ t('feedback.review.pending', {count: item.badge}) }}</v-chip>
            </template>
            <v-card-text>{{ item.description }}</v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>
