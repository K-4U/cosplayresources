<script setup lang="ts">
definePage({meta: {titleKey: 'admin.title', requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {useAbility} from '@casl/vue'
import type {Action, AppAbility, Subject} from '@/plugins/ability'
import {getEnabledModules} from '@/modules'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()
const router = useRouter()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
])

/**
 * One section per module, in module order: the static cards of its admin pages (`adminCard` page meta) and the custom cards
 * it lists in `adminComponents`, each only for people who pass its ability. The hub knows no module.
 */
const overview = computed(() => getEnabledModules()
    .filter(mod => mod.adminTiles && can((mod.adminTiles.ability?.action ?? 'admin') as Action, (mod.adminTiles.ability?.subject ?? mod.key) as Subject))
    .map(mod => ({key: mod.slug, component: mod.adminTiles!.component})))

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

  return getEnabledModules()
      .map(mod => ({
        key: mod.slug,
        icon: mod.icon ?? 'mdi:cog',
        label: mod.i18nKey ? t(mod.i18nKey) : mod.slug,
        items: (grouped.get(mod.key) ?? []).map(r => ({
          icon: r.meta.adminCard!.icon,
          title: r.meta.adminCard!.title,
          description: r.meta.adminCard!.description,
          to: r.path,
        })),
        components: (mod.adminComponents ?? [])
            .filter(entry => can((entry.ability?.action ?? 'admin') as Action, (entry.ability?.subject ?? mod.key) as Subject))
            .map(entry => entry.component),
      }))
      .filter(section => section.items.length || section.components.length)
})
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-[28px] leading-9 font-heading mb-6">{{ t('admin.title') }}</h1>

    <template v-if="overview.length">
      <div class="flex items-center gap-2 mt-6 mb-3">
        <v-icon color="medium-emphasis" icon="mdi:view-dashboard-outline" size="small"/>
        <span class="text-[11px] leading-4 text-medium-emphasis font-bold">{{ t('admin.overview') }}</span>
      </div>
      <v-divider class="mb-4"/>
      <v-row class="mb-2">
        <component :is="tiles.component" v-for="tiles in overview" :key="tiles.key"/>
      </v-row>
    </template>

    <template v-for="section in sections" :key="section.key">
      <div class="flex items-center gap-2 mt-6 mb-3">
        <v-icon :icon="section.icon" color="medium-emphasis" size="small"/>
        <span class="text-[11px] leading-4 text-medium-emphasis font-bold">{{ section.label }}</span>
      </div>
      <v-divider class="mb-4"/>
      <v-row class="mb-2">
        <v-col v-for="item in section.items" :key="item.to" cols="12" sm="6" md="4">
          <v-card
              :prepend-icon="item.icon"
              :title="item.title"
              :to="item.to"
              class="h-full"
          >
            <v-card-text>{{ item.description }}</v-card-text>
          </v-card>
        </v-col>
        <v-col v-for="(card, index) in section.components" :key="`component-${index}`" cols="12" sm="6" md="4">
          <component :is="card"/>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>
