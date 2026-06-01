<script setup lang="ts">
definePage({meta: {requiresAuth: true, action: 'admin', subject: 'RolePermission'}})
import {computed, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {Schema} from '../../../../amplify/data/resource'
import {allGroups} from '../../../../amplify/auth/groups'
import type {Action, AppAbility, Subject} from '@/plugins/ability'
import {MODULES} from '@/plugins/ability'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import SectionCard from '@/components/layout/SectionCard.vue'
import CenteredSpinner from '@/components/CenteredSpinner.vue'
import {useData} from '@/composables/useData'
import {useToastStore} from '@/stores/toast'

const GROUPS = ['Unauthenticated', ...allGroups]

type PermissionKey = string
type PermissionEntry = {id?: string; enabled: boolean}
type PermissionMap = Record<PermissionKey, PermissionEntry>
type RolePermissionRecord = Pick<Schema['RolePermission']['type'], 'id' | 'group' | 'action' | 'subject' | 'enabled'>
type PermissionCategoryKey = 'content' | 'community' | 'taxonomy' | 'users' | 'system'
type SubjectConfig = {subject: Subject; actions: Action[]}
type PermissionCategory = {
  key: PermissionCategoryKey
  icon: string
  subjects: SubjectConfig[]
}
type LockState = {enabled: boolean; message: string}

const CATEGORY_META: Record<string, {icon: string}> = {
  content: {icon: 'mdi:file-document-multiple-outline'},
  community: {icon: 'mdi:account-group-outline'},
  taxonomy: {icon: 'mdi:tag-multiple-outline'},
  users: {icon: 'mdi:account-cog-outline'},
  system: {icon: 'mdi:cog-outline'},
}

const publicReadSubjects = new Set([...MODULES].filter(m => m.publicRead).map(m => m.key))

const PERMISSION_CATEGORIES = Object.keys(CATEGORY_META).flatMap(categoryKey => {
  const subjects: SubjectConfig[] = [...MODULES]
    .filter(m => m.category === categoryKey && m.getActions().length > 0)
    .map(m => ({subject: m.key as Subject, actions: [...m.getActions()] as Action[]}))
  if (subjects.length === 0) return []
  return [{key: categoryKey as PermissionCategoryKey, icon: CATEGORY_META[categoryKey].icon, subjects}]
})

const {t} = useI18n()
const router = useRouter()
const {can} = useAbility<AppAbility>()
const client = useData()
const toast = useToastStore()

const loading = ref(true)
const selectedGroup = ref<string | null>(null)
const permissionMap = ref<PermissionMap>({})
const savingMap = ref<Record<PermissionKey, boolean>>({})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('admin.breadcrumb'), to: '/admin'},
  {title: t('admin.permissions.title'), disabled: true},
])

const selectedGroupLabel = computed(() => selectedGroup.value ? groupLabel(selectedGroup.value) : '')

function permissionKey(group: string, action: Action, subject: Subject): PermissionKey {
  return `${group}:${action}:${subject}`
}

function groupLabel(group: string) {
  const key = `admin.permissions.groups.${group}`
  const translated = t(key)
  return translated === key ? group : translated
}

function actionLabel(action: Action) {
  return action.charAt(0).toUpperCase() + action.slice(1)
}

function getLockState(group: string, action: Action, subject: Subject): LockState | null {
  if (group === 'Admin' && action === 'admin' && subject === 'RolePermission') {
    return {enabled: true, message: t('admin.permissions.lockedOn')}
  }

  if (group === 'Unauthenticated') {
    if (action !== 'read') {
      return {enabled: false, message: t('admin.permissions.lockedOff')}
    }

    if (!publicReadSubjects.has(subject)) {
      return {enabled: false, message: t('admin.permissions.lockedOff')}
    }
  }

  return null
}

function permissionEnabled(group: string, action: Action, subject: Subject) {
  const lockState = getLockState(group, action, subject)

  if (lockState?.enabled) {
    return true
  }

  return permissionMap.value[permissionKey(group, action, subject)]?.enabled ?? false
}

function isSaving(group: string, action: Action, subject: Subject) {
  return Boolean(savingMap.value[permissionKey(group, action, subject)])
}

function setSaving(group: string, action: Action, subject: Subject, value: boolean) {
  savingMap.value[permissionKey(group, action, subject)] = value
}

function ensureResultOk(result: {errors?: Array<{message?: string | null}> | null}) {
  if (result.errors?.length) {
    throw new Error(result.errors[0]?.message || 'Unknown error')
  }
}

async function loadPermissions() {
  loading.value = true

  try {
    const records: RolePermissionRecord[] = []
    let nextToken: string | undefined = undefined

    do {
      const result: any = await (client as any).models.RolePermission.list({
        authMode: 'userPool',
        limit: 100,
        nextToken,
      })
      ensureResultOk(result)
      records.push(...(result.data ?? []))
      nextToken = result.nextToken ?? undefined
    } while (nextToken)

    const nextMap: PermissionMap = {}

    for (const record of records) {
      nextMap[permissionKey(record.group, record.action as Action, record.subject as Subject)] = {
        id: record.id,
        enabled: record.enabled,
      }
    }

    nextMap[permissionKey('Admin', 'admin', 'RolePermission')] = {
      id: nextMap[permissionKey('Admin', 'admin', 'RolePermission')]?.id,
      enabled: true,
    }

    permissionMap.value = nextMap
  } catch (error) {
    console.error('Failed to load permissions:', error)
    toast.error(t('admin.permissions.error'))
  } finally {
    loading.value = false
  }
}

async function togglePermission(group: string, action: Action, subject: Subject, enabled: boolean) {
  if (getLockState(group, action, subject)) {
    return
  }

  const key = permissionKey(group, action, subject)
  const previous = permissionMap.value[key]

  permissionMap.value[key] = {
    id: previous?.id,
    enabled,
  }
  setSaving(group, action, subject, true)

  try {
    if (previous?.id) {
      const result: any = await (client as any).models.RolePermission.update(
        {id: previous.id, enabled},
        {authMode: 'userPool'}
      )
      ensureResultOk(result)
      permissionMap.value[key] = {id: previous.id, enabled}
    } else if (enabled) {
      const result: any = await (client as any).models.RolePermission.create(
        {group, action, subject, enabled},
        {authMode: 'userPool'}
      )
      ensureResultOk(result)
      permissionMap.value[key] = {
        id: result.data?.id,
        enabled,
      }
    } else {
      delete permissionMap.value[key]
    }

    toast.success(t('admin.permissions.saved'))
  } catch (error) {
    if (previous) {
      permissionMap.value[key] = previous
    } else {
      delete permissionMap.value[key]
    }

    console.error('Failed to save permission:', error)
    toast.error(t('admin.permissions.error'))
  } finally {
    setSaving(group, action, subject, false)
  }
}

watch(selectedGroup, async (group, previousGroup) => {
  if (group && group !== previousGroup) {
    await loadPermissions()
  }
})

onMounted(async () => {
  if (!can('admin', 'RolePermission')) {
    await router.replace('/admin')
    return
  }

  await loadPermissions()
})
</script>

<template>
  <v-container fluid class="py-6">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div class="d-flex flex-column flex-md-row align-md-center justify-space-between ga-4 mb-6">
      <div>
        <h1 class="text-h4 font-weight-bold mb-2">{{ t('admin.permissions.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis mb-0">{{ t('admin.permissions.subtitle') }}</p>
      </div>
    </div>

    <v-row align="start">
      <v-col cols="12" lg="3" md="4">
        <v-card class="glass-card permissions-sidebar" elevation="0">
          <v-card-text class="pa-4 pa-md-5">
            <div class="text-overline text-medium-emphasis font-weight-bold mb-3">
              {{ t('admin.permissions.selectGroup') }}
            </div>

            <div class="d-flex flex-column ga-3">
              <v-card
                v-for="group in GROUPS"
                :key="group"
                :color="selectedGroup === group ? 'primary' : undefined"
                :variant="selectedGroup === group ? 'tonal' : 'text'"
                class="group-option"
                elevation="0"
                role="button"
                tabindex="0"
                @click="selectedGroup = group"
                @keydown.enter="selectedGroup = group"
                @keydown.space.prevent="selectedGroup = group"
              >
                <v-card-text class="pa-4">
                  <div class="d-flex align-center justify-space-between ga-3">
                    <div class="text-subtitle-2 font-weight-bold">{{ groupLabel(group) }}</div>
                    <v-icon
                      :color="selectedGroup === group ? 'primary' : 'medium-emphasis'"
                      icon="mdi:chevron-right"
                    />
                  </div>
                </v-card-text>
              </v-card>
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" lg="9" md="8">
        <CenteredSpinner v-if="loading" class="py-16"/>

        <v-card v-else-if="!selectedGroup" class="glass-card" elevation="0">
          <v-card-text class="py-16 text-center">
            <v-icon class="mb-4" color="primary" icon="mdi:shield-key-outline" size="56"/>
            <div class="text-h6 font-weight-bold mb-2">{{ t('admin.permissions.selectGroup') }}</div>
            <p class="text-body-1 text-medium-emphasis mb-0">{{ t('admin.permissions.subtitle') }}</p>
          </v-card-text>
        </v-card>

        <div v-else>
          <div class="d-flex align-center ga-3 mb-4 flex-wrap">
            <v-chip color="primary" prepend-icon="mdi:account-group" variant="tonal">
              {{ selectedGroupLabel }}
            </v-chip>
          </div>

          <v-row>
            <v-col
              v-for="category in PERMISSION_CATEGORIES"
              :key="category.key"
              cols="12"
              xl="6"
            >
              <SectionCard :icon="category.icon" :title="t(`admin.permissions.categories.${category.key}`)">
                <div class="d-flex flex-column ga-4">
                  <v-card
                    v-for="subjectConfig in category.subjects"
                    :key="subjectConfig.subject"
                    class="permission-subject"
                    elevation="0"
                  >
                    <v-card-text class="pa-4">
                      <div class="d-flex flex-column ga-4">
                        <div class="d-flex align-center justify-space-between ga-3 flex-wrap">
                          <v-chip size="small" variant="tonal">{{ subjectConfig.subject }}</v-chip>
                        </div>

                        <div class="permission-switches">
                          <template v-for="action in subjectConfig.actions" :key="`${subjectConfig.subject}:${action}`">
                            <v-tooltip
                              v-if="getLockState(selectedGroup, action, subjectConfig.subject)"
                              :text="getLockState(selectedGroup, action, subjectConfig.subject)?.message"
                            >
                              <template #activator="{ props }">
                                <span v-bind="props" class="permission-switch">
                                  <v-switch
                                    :disabled="true"
                                    :label="actionLabel(action)"
                                    :model-value="getLockState(selectedGroup, action, subjectConfig.subject)?.enabled"
                                    color="primary"
                                    density="compact"
                                    hide-details
                                    inset
                                  />
                                </span>
                              </template>
                            </v-tooltip>

                            <span v-else class="permission-switch">
                              <v-switch
                                :disabled="isSaving(selectedGroup, action, subjectConfig.subject)"
                                :label="actionLabel(action)"
                                :loading="isSaving(selectedGroup, action, subjectConfig.subject)"
                                :model-value="permissionEnabled(selectedGroup, action, subjectConfig.subject)"
                                color="primary"
                                density="compact"
                                hide-details
                                inset
                                @update:model-value="value => selectedGroup && togglePermission(selectedGroup, action, subjectConfig.subject, !!value)"
                              />
                            </span>
                          </template>
                        </div>
                      </div>
                    </v-card-text>
                  </v-card>
                </div>
              </SectionCard>
            </v-col>
          </v-row>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.permissions-sidebar {
  position: sticky;
  top: 96px;
}

.group-option {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  cursor: pointer;
  transition: transform 0.2s ease, border-color 0.2s ease, background-color 0.2s ease;
}

.group-option:hover {
  transform: translateY(-1px);
}

.permission-subject {
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.permission-switches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}

.permission-switch {
  min-width: 110px;
}

@media (max-width: 959px) {
  .permissions-sidebar {
    position: static;
  }

  .permission-switch {
    min-width: 140px;
  }
}
</style>
