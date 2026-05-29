<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/layout/AppBreadcrumbs.vue'

const {t} = useI18n()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), disabled: true}
]
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <h1 class="text-h4 mb-6">{{ t('admin.title') }}</h1>
    <v-row>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.users.title')" class="glass-card" elevation="0" prepend-icon="mdi:account-group"
                to="/admin/users">
          <v-card-text>{{ t('admin.users.description') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.content.title')" class="glass-card" elevation="0" prepend-icon="mdi:folder-cog"
                to="/admin/content">
          <v-card-text>{{ t('admin.content.description') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.tags.title')" class="glass-card" elevation="0" prepend-icon="mdi:tag-multiple"
                to="/admin/tags">
          <v-card-text>{{ t('admin.tags.description') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.news.title')" class="glass-card" elevation="0" prepend-icon="mdi:newspaper-variant"
                to="/admin/news">
          <v-card-text>{{ t('admin.news.description') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="glass-card" elevation="0" prepend-icon="mdi:history" title="Audit Log"
                to="/admin/audit">
          <v-card-text>Review audit trail entries for admin and moderation changes.</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.content.tags')" class="glass-card" elevation="0" prepend-icon="mdi:tag-multiple"
                to="/admin/content">
          <v-card-text>{{ t('admin.content.tagsDescription') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.tipTags.title')" class="glass-card" elevation="0"
                prepend-icon="mdi:tag-multiple-outline" to="/admin/tip-tags">
          <v-card-text>{{ t('admin.tipTags.description') }}</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card :title="t('admin.materials.title')" class="glass-card" elevation="0"
                prepend-icon="mdi:package-variant-closed" to="/admin/materials">
          <v-card-text>{{ t('admin.materials.description') }}</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
