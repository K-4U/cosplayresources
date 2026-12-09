<script lang="ts" setup>
definePage({meta: {titleKey: 'pageTitles.profile.title', action: 'read', subject: 'User'}})
import {computed, reactive, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import type {Schema} from '@amplify/data/resource'
import {useI18n} from 'vue-i18n'
import {useAbility} from '@casl/vue'
import {defineAbilityFor, type AppAbility, type Subject} from '@/plugins/ability'
import {useData} from '@/composables/useData'
import {useGroupCache} from '@/composables/useGroupCache'
import type {AppModule} from '@/modules'
import {getEnabledModules} from '@/modules'
import NotFoundPage from '@/components/ui/NotFoundPage.vue'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import ProfileInfoCard from '@/modules/users/components/profile/ProfileInfoCard.vue'
import ProfileBioCard from '@/modules/users/components/ProfileBioCard.vue'
import {captureHandledError} from '@/plugins/sentry'
import {useAuth} from '@/modules/users/composables/useAuth'
import {usePageActions} from '@/composables/usePageActions'
import {usePageTitle} from '@/composables/usePageTitle'

const {t} = useI18n()
const route = useRoute()
const router = useRouter()
const {user} = useAuth()
const client = useData()
const {can} = useAbility<AppAbility>()
const {getRole} = useGroupCache()

const profile = ref<Schema['Profile']['type'] | null>(null)
usePageTitle(() => profile.value?.nickname || profile.value?.username)
const profileLoading = ref(true)
const profileNotFound = ref(false)
const loadError = ref('')
const tab = ref<string>()
/** Tape color, tilt and resting height of the tabs, repeated when there are more tabs than looks. */
const TAB_LOOKS = [
  'h-9! -rotate-[1.5deg] bg-primary/35',
  'h-10! rotate-1 bg-secondary/35',
  'h-9! -rotate-1 bg-warning/40',
  'h-10! rotate-[1.5deg] bg-info/35',
]
/** Items per profile module, as reported by the sections once they have loaded. */
const counts = reactive<Record<string, number>>({})

const routeUsername = computed(() => {
  const username = (route.params as { username?: string }).username
  if (typeof username !== 'string') return ''
  return username.replace(/^@+/, '')
})

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: routeUsername.value ? `@${routeUsername.value}` : t('publicProfile.title'), disabled: true}
])

/** What the member we are looking at may do; a tab only shows for modules they can add to (News needs a moderator). */
const memberAbility = computed(() => {
  const role = getRole(profile.value?.userId)
  return defineAbilityFor(['User', ...(role ? [role === 'admin' ? 'Admin' : 'Moderator'] : [])], profile.value?.userId ?? '')
})

const profileModules = computed(
    () =>
        getEnabledModules().filter(
            module => Boolean(module.profileComponent)
                && can('read', module.key as Subject)
                && memberAbility.value.can('create', module.key as Subject)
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

// Your own profile only (the same rule as the Edit Profile button in the sidebar).
usePageActions(() => [
  {
    id: 'profile.edit',
    labelKey: 'publicProfile.editProfile',
    icon: 'mdi:pencil',
    key: 'e',
    permitted: () => !!user.value && user.value.userId === profile.value?.userId,
    run: () => router.push(`/profile/@${routeUsername.value}/edit`),
  },
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <div v-if="profileLoading" class="flex min-h-60 items-center justify-center">
      <v-progress-circular :size="64" color="primary" indeterminate/>
    </div>

    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>

    <NotFoundPage v-else-if="profileNotFound"/>

    <div v-else-if="profile" class="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <div class="flex min-w-0 flex-col gap-8 lg:col-span-8">
        <ProfileBioCard :profile="profile"/>

        <div>
          <!-- Craft-notebook tabs: each in its own tape color, a little crooked and tucked behind the card; the selected one straightens and rises, and they slide when the selection changes. -->
          <v-tabs v-model="tab" class="relative z-0" height="60" hide-slider>
            <v-tab
                v-for="(m, index) in profileModules"
                :key="m.key"
                :class="TAB_LOOKS[index % TAB_LOOKS.length]"
                :prepend-icon="m.icon"
                :value="m.key"
                class="mr-1 origin-bottom self-end transition-[height,rotate] duration-300 rounded-t-lg! rounded-b-none! border border-b-0 border-line-strong [&.v-tab--selected]:h-[60px]! [&.v-tab--selected]:rotate-0"
            >
              {{ t(`publicProfile.tabs.${m.slug}`) }}
              <v-chip v-if="m.key in counts" class="ml-2" size="x-small">{{ counts[m.key] }}</v-chip>
            </v-tab>
          </v-tabs>

          <v-window v-model="tab" class="relative z-10 -mt-1.5 [&_.v-card]:rounded-tl-none! [&_.v-window-y-reverse-transition-leave-to]:opacity-0">
            <v-window-item v-for="m in profileModules" :key="m.key" :value="m.key" eager reverse-transition="v-window-y-reverse-transition" transition="v-window-y-reverse-transition">
              <component :is="m.profileComponent" :user-id="profile.userId" @count="counts[m.key] = $event"/>
            </v-window-item>
          </v-window>
        </div>
      </div>

      <!-- Sidebar like on the store and tip pages; first on small screens, where the page is one column. -->
      <aside class="lg:col-span-4 max-lg:order-first">
        <ProfileInfoCard :profile="profile"/>
      </aside>
    </div>
  </v-container>
</template>
