<script setup lang="ts">
definePage({meta: {requiresAuth: true}})
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()
const {can} = useAbility<AppAbility>()

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
])

const canAdmin = (subject: Subject) => can('admin', subject)

const sections = computed(() => ([
  {
    key: 'security',
    icon: 'mdi:shield-account',
    label: t('admin.sections.security'),
    items: [
      ...(canAdmin('User')
        ? [{
          icon: 'mdi:account-group',
          title: t('admin.users.title'),
          description: t('admin.users.description'),
          to: '/admin/users'
        }]
        : []),
      ...(canAdmin('AuditLog')
        ? [{
          icon: 'mdi:history',
          title: t('admin.audit.title'),
          description: t('admin.audit.description'),
          to: '/admin/audit-log'
        }]
        : []),
      ...(canAdmin('RolePermission')
        ? [{
          icon: 'mdi:shield-key-outline',
          title: t('admin.permissions.title'),
          description: t('admin.permissions.subtitle'),
          to: '/admin/role-permission'
        }]
        : []),
    ],
  },
  {
    key: 'news',
    icon: 'mdi:newspaper-variant',
    label: t('admin.sections.news'),
    items: canAdmin('News')
      ? [{
        icon: 'mdi:newspaper-variant',
        title: t('admin.news.title'),
        description: t('admin.news.description'),
        to: '/admin/news'
      }]
      : [],
  },
  {
    key: 'stores',
    icon: 'mdi:store',
    label: t('admin.sections.stores'),
    items: [
      ...(canAdmin('Tag')
        ? [{
          icon: 'mdi:tag-multiple',
          title: t('admin.tags.title'),
          description: t('admin.tags.description'),
          to: '/admin/tags'
        }]
        : []),
      ...(canAdmin('Store')
        ? [{
          icon: 'mdi:store-outline',
          title: t('admin.allStores.title'),
          description: t('admin.allStores.description'),
          to: '/admin/stores'
        }]
        : []),
    ],
  },
  {
    key: 'tips',
    icon: 'mdi:lightbulb-on',
    label: t('admin.sections.tips'),
    items: [
      ...(canAdmin('Tag')
        ? [{
          icon: 'mdi:tag-multiple-outline',
          title: t('admin.tipTags.title'),
          description: t('admin.tipTags.description'),
          to: '/admin/tags/tip-tags'
        }]
        : []),
      ...(canAdmin('Material')
        ? [{
          icon: 'mdi:package-variant-closed',
          title: t('admin.materials.title'),
          description: t('admin.materials.description'),
          to: '/admin/materials'
        }]
        : []),
      ...(canAdmin('Tip')
        ? [{
          icon: 'mdi:lightbulb-on-outline',
          title: t('admin.allTips.title'),
          description: t('admin.allTips.description'),
          to: '/admin/tips'
        }]
        : []),
    ],
  },
]).filter(section => section.items.length > 0))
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
