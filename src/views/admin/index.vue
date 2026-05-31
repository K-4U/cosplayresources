<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
]

const sections = [
  {
    key: 'security',
    icon: 'mdi:shield-account',
    label: t('admin.sections.security'),
    items: [
      {
        icon: 'mdi:account-group',
        title: t('admin.users.title'),
        description: t('admin.users.description'),
        to: '/admin/users'
      },
      {
        icon: 'mdi:history',
        title: t('admin.audit.title'),
        description: t('admin.audit.description'),
        to: '/admin/audit'
      },
    ],
  },
  {
    key: 'news',
    icon: 'mdi:newspaper-variant',
    label: t('admin.sections.news'),
    items: [
      {
        icon: 'mdi:newspaper-variant',
        title: t('admin.news.title'),
        description: t('admin.news.description'),
        to: '/admin/news'
      },
    ],
  },
  {
    key: 'stores',
    icon: 'mdi:store',
    label: t('admin.sections.stores'),
    items: [
      {
        icon: 'mdi:tag-multiple',
        title: t('admin.tags.title'),
        description: t('admin.tags.description'),
        to: '/admin/tags'
      },
      {
        icon: 'mdi:store-outline',
        title: t('admin.allStores.title'),
        description: t('admin.allStores.description'),
        to: '/admin/stores'
      },
    ],
  },
  {
    key: 'tips',
    icon: 'mdi:lightbulb-on',
    label: t('admin.sections.tips'),
    items: [
      {
        icon: 'mdi:tag-multiple-outline',
        title: t('admin.tipTags.title'),
        description: t('admin.tipTags.description'),
        to: '/admin/tip-tags'
      },
      {
        icon: 'mdi:package-variant-closed',
        title: t('admin.materials.title'),
        description: t('admin.materials.description'),
        to: '/admin/materials'
      },
      {
        icon: 'mdi:lightbulb-on-outline',
        title: t('admin.allTips.title'),
        description: t('admin.allTips.description'),
        to: '/admin/tips'
      },
    ],
  },
]
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-h4 mb-6">{{ t('admin.title') }}</h1>

    <template v-for="section in sections" :key="section.key">
      <div class="d-flex align-center gap-2 mt-6 mb-3">
        <v-icon :icon="section.icon" color="medium-emphasis" size="small"/>
        <span class="text-overline text-medium-emphasis font-weight-bold">{{ section.label }}</span>
      </div>
      <v-divider class="mb-4"/>
      <v-row class="mb-2">
        <v-col v-for="item in section.items" :key="item.to" cols="12" md="4">
          <v-card
              :prepend-icon="item.icon"
              :title="item.title"
              :to="item.to"
              class="glass-card h-100"
              elevation="0"
          >
            <v-card-text>{{ item.description }}</v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>
