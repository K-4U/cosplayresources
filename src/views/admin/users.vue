<script setup lang="ts">
import {onMounted, ref} from 'vue'
import type {Schema} from '../../../amplify/data/resource'
import {useData} from '../../composables/useData'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../../components/AppBreadcrumbs.vue'

const {t} = useI18n()
const client = useData()
const users = ref<Schema['Profile']['type'][]>([])
const loading = ref(true)

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.users.breadcrumb'), disabled: true}
]

async function fetchUsers() {
  loading.value = true
  try {
    const { data } = await client.models.Profile.list({})
    users.value = data
  } catch (err) {
    console.error('Fetch users error:', err)
  } finally {
    loading.value = false
  }
}

onMounted(fetchUsers)
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-6">{{ t('admin.users.title') }}</h1>

        <v-card :loading="loading" class="glass-card" elevation="0">
          <v-table>
            <thead>
              <tr>
                <th>{{ t('admin.users.columnName') }}</th>
                <th>{{ t('admin.users.columnPronouns') }}</th>
                <th>{{ t('admin.users.columnLastLogin') }}</th>
                <th>{{ t('admin.users.columnActions') }}</th>
              </tr>
            </thead>
            <tbody>
            <tr v-for="user in users" :key="user.userId">
                <td>{{ user.name }}</td>
                <td>{{ user.pronouns }}</td>
              <td>{{
                  user.lastLogin ? new Date(user.lastLogin).toLocaleString('en-GB') : t('admin.users.neverLoggedIn')
                }}
              </td>
                <td>
                  <v-btn :title="t('admin.users.banUser')" color="error" icon="mdi-block-helper" variant="text"></v-btn>
                  <v-btn :title="t('admin.users.editPermissions')" color="primary" icon="mdi-account-edit"
                         variant="text"></v-btn>
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
