<script setup lang="ts">
definePage({meta: {requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import type {AppModule} from '@/modules'
import {MODULES} from '@/modules'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const router = useRouter()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
])

const sections = computed(() => {
  const permitted = router.getRoutes()
      .filter(r => r.path.startsWith('/admin/') && r.meta.adminCard && r.meta.subject)
      .filter(r => can('admin', r.meta.subject as Subject))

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
        })),
      }))
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-headline-medium mb-6">{{ t('admin.title') }}</h1>

    <template v-for="section in sections" :key="section.key">
      <div class="d-flex align-center gap-2 mt-6 mb-3">
        <v-icon :icon="section.icon" color="medium-emphasis" size="small"/>
        <span class="text-label-small text-medium-emphasis font-weight-bold">{{ section.label }}</span>
      </div>
      <v-divider class="mb-4"/>
      <v-row class="mb-2">
        <v-col v-for="item in section.items" :key="item.to" cols="12" md="4">
          <v-card
              :prepend-icon="item.icon"
              :title="item.title"
              :to="item.to"
              class="tactile-card h-100"
              elevation="0"
          >
            <v-card-text>{{ item.description }}</v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>
