<script lang="ts" setup>
definePage({meta: {action: 'read', subject: 'User'}})
import {computed, ref, watch} from 'vue'
import {useRoute} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import type {AppAbility, Subject} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import type {AppModule} from '@/modules'
import {MODULES} from '@/modules'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ProfileInfoCard from '@/modules/users/components/profile/ProfileInfoCard.vue'
import ProfileBioCard from '@/modules/users/components/ProfileBioCard.vue'
import {captureHandledError} from '@/plugins/sentry'

const {t} = useI18n()
const route = useRoute()
const client = useData()
const {can} = useAbility<AppAbility>()

const profile = ref<Schema['Profile']['type'] | null>(null)
const profileLoading = ref(true)
const profileNotFound = ref(false)
const loadError = ref('')

const routeUsername = computed(() => {
  const username = (route.params as { username?: string }).username
  if (typeof username !== 'string') return ''
  return username.replace(/^@+/, '')
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: routeUsername.value ? `@${routeUsername.value}` : t('publicProfile.title'), disabled: true}
])

const profileModules = computed(
    () =>
        (MODULES as readonly AppModule[]).filter(
            module => Boolean(module.profileComponent) && can('read', module.key as Subject)
        ) as Array<AppModule & { profileComponent: NonNullable<AppModule['profileComponent']> }>
)

async function loadProfile() {
  const username = routeUsername.value.trim()
  profileLoading.value = true
  profileNotFound.value = false
  loadError.value = ''
  profile.value = null

  if (!username) {
    profileNotFound.value = true
    profileLoading.value = false
    return
  }

  try {
    const {data: profiles} = await client.models.Profile.list({filter: {username: {eq: username}}})
    const found = profiles[0] ?? null
    profile.value = found
    if (!found) profileNotFound.value = true
  } catch (error) {
    captureHandledError(error, { context: 'PublicProfile.load' })
    console.error('Failed to load public profile:', error)
    loadError.value = t('publicProfile.loadFailed')
  } finally {
    profileLoading.value = false
  }
}

watch(routeUsername, () => {
  void loadProfile()
}, {immediate: true})
</script>

<template>
  <v-container class="py-6">
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="profileLoading" class="flex items-center justify-center" style="min-height: 240px;">
      <v-progress-circular :size="56" color="primary" indeterminate/>
    </div>

    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>

    <NotFoundPage v-else-if="profileNotFound"/>

    <template v-else-if="profile">
      <v-row class="items-stretch mb-4">
        <v-col cols="12" md="4">
          <ProfileInfoCard :profile="profile" :show-edit-button="true"/>
        </v-col>
        <v-col cols="12" md="8">
          <ProfileBioCard :profile="profile"/>
        </v-col>
      </v-row>

      <component
          :is="m.profileComponent"
          v-for="m in profileModules"
          :key="m.key"
          :user-id="profile.userId"
      />
    </template>
  </v-container>
</template>
