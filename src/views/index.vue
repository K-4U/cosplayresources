<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import type {Schema} from '../../amplify/data/resource'
import {useAuth} from '../modules/auth/composables/useAuth'
import {useData} from '../composables/useData'
import MarkdownRenderer from '../components/ui/MarkdownRenderer.vue'

const {t} = useI18n()
const {user} = useAuth()
const client = useData()

const recentStores = ref<Schema['Store']['type'][]>([])
const recentTips = ref<Schema['Tip']['type'][]>([])
const recentComments = ref<Schema['Comment']['type'][]>([])
const recentNews = ref<Schema['NewsItem']['type'][]>([])
const dashboardLoading = ref(false)

type CommentContext = { title: string; route: string }
const commentContextMap = ref<Record<string, CommentContext>>({})

function truncateContent(content: string | null | undefined, maxChars = 800): string {
  if (!content) return ''
  if (content.length <= maxChars) return content
  const cut = content.lastIndexOf(' ', maxChars)
  return content.slice(0, cut > 0 ? cut : maxChars) + '…'
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {day: '2-digit', month: 'short', year: 'numeric'}).format(new Date(value))
}

async function enrichComments(comments: Schema['Comment']['type'][]) {
  const storeIds = [...new Set(comments.map(c => c.storeId).filter(Boolean) as string[])]
  const tipIds = [...new Set(comments.map(c => (c as any).tipId).filter(Boolean) as string[])]
  const newsIds = [...new Set(comments.map(c => c.newsItemId).filter(Boolean) as string[])]

  const [storeResults, tipResults, newsResults] = await Promise.all([
    Promise.all(storeIds.map(id => client.models.Store.get({id}).catch(() => null))),
    Promise.all(tipIds.map(id => (client.models.Tip as any).get({id}).catch(() => null))),
    Promise.all(newsIds.map(id => (client.models.NewsItem as any).get({id}).catch(() => null))),
  ])

  const map: Record<string, CommentContext> = {}
  for (const c of comments) {
    if (c.storeId) {
      const store = storeResults[storeIds.indexOf(c.storeId)]?.data
      map[c.id] = {title: store?.name ?? t('home.dashboard.onAStore'), route: `/stores/${c.storeId}`}
    } else if ((c as any).tipId) {
      const tip = tipResults[tipIds.indexOf((c as any).tipId)]?.data
      map[c.id] = {title: tip?.title ?? t('home.dashboard.onATip'), route: `/tips/${(c as any).tipId}`}
    } else if (c.newsItemId) {
      const news = newsResults[newsIds.indexOf(c.newsItemId)]?.data
      map[c.id] = {title: news?.title ?? t('home.dashboard.onNews'), route: `/news/${c.newsItemId}`}
    }
  }
  commentContextMap.value = map
}

async function loadDashboard() {
  dashboardLoading.value = true
  try {
    const [storesRes, tipsRes, commentsRes, newsRes] = await Promise.all([
      client.models.Store.list(),
      client.models.Tip.list({filter: {published: {eq: true}}}),
      client.models.Comment.list(),
      client.models.NewsItem.list({filter: {published: {eq: true}}}),
    ])
    const byDate = (a: { createdAt?: string | null }, b: { createdAt?: string | null }) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    recentStores.value = [...storesRes.data].sort(byDate).slice(0, 5)
    recentTips.value = [...tipsRes.data].sort(byDate).slice(0, 5)
    recentComments.value = [...commentsRes.data].sort(byDate).slice(0, 5)
    recentNews.value = [...newsRes.data].sort(byDate).slice(0, 3)
    await enrichComments(recentComments.value)
  } finally {
    dashboardLoading.value = false
  }
}

onMounted(() => {
  if (user.value) void loadDashboard()
})
</script>

<template>
  <!-- ── LOGGED-IN DASHBOARD ─────────────────────────────────────── -->
  <template v-if="user">
    <v-container class="py-8">
      <h1 class="text-h4 font-weight-black mb-2">{{ t('home.dashboard.title') }}</h1>
      <p class="text-medium-emphasis mb-6">{{ t('home.dashboard.subtitle') }}</p>

      <!-- ── RECENT NEWS (featured at top) ── -->
      <template v-if="dashboardLoading">
        <v-card class="glass-card mb-8" elevation="0">
          <v-card-text class="pa-6">
            <v-skeleton-loader v-for="i in 2" :key="`ns-${i}`" class="mb-3" type="article"/>
          </v-card-text>
        </v-card>
      </template>
      <v-card v-else class="glass-card mb-8" elevation="0">
        <v-card-text class="pa-6">
          <div class="d-flex align-center ga-2 mb-4">
            <v-icon color="warning">mdi:newspaper-variant-outline</v-icon>
            <span class="text-h6 font-weight-bold">{{ t('home.dashboard.recentNews') }}</span>
            <v-spacer/>
            <v-btn append-icon="mdi:arrow-right" class="text-none font-weight-bold px-0" color="warning" to="/news"
                   variant="text">
              {{ t('home.readNews') }}
            </v-btn>
          </div>

          <p v-if="!recentNews.length" class="text-body-2 text-medium-emphasis font-italic">
            {{ t('home.dashboard.noNews') }}</p>

          <template v-for="(item, index) in recentNews" :key="item.id">
            <v-divider v-if="index > 0" class="my-6"/>
            <h2 class="text-h5 font-weight-bold mb-1 text-break">{{ item.title }}</h2>
            <div class="d-flex align-center ga-1 text-caption text-medium-emphasis mb-3">
              <v-icon size="13">mdi:calendar-outline</v-icon>
              <span>{{ formatDate(item.createdAt) }}</span>
            </div>
            <MarkdownRenderer
                v-if="item.content"
                :content="truncateContent(item.content)"
                class="text-body-2 news-preview-md mb-3"
            />
            <p v-else-if="item.summary" class="text-body-2 text-medium-emphasis mb-3">{{ item.summary }}</p>
            <v-btn
                :to="`/news/${item.id}`"
                append-icon="mdi:arrow-right"
                class="text-none font-weight-bold px-0"
                color="warning"
                variant="text"
            >{{ t('home.dashboard.readMore') }}
            </v-btn>
          </template>
        </v-card-text>
      </v-card>

      <!-- ── ACTIVITY CARDS ── -->
      <v-row>
        <!-- Recent Stores -->
        <v-col cols="12" md="4">
          <v-card class="glass-card h-100" elevation="0">
            <v-card-text class="pa-6">
              <div class="d-flex align-center ga-2 mb-4">
                <v-icon color="primary">mdi:store-outline</v-icon>
                <span class="text-h6 font-weight-bold">{{ t('home.dashboard.recentStores') }}</span>
              </div>
              <template v-if="dashboardLoading">
                <v-skeleton-loader v-for="i in 3" :key="`ss-${i}`" class="mb-3" type="list-item-two-line"/>
              </template>
              <template v-else-if="recentStores.length">
                <v-list class="bg-transparent pa-0">
                  <v-list-item
                      v-for="store in recentStores"
                      :key="store.id"
                      :subtitle="store.description ? store.description.slice(0, 60) + (store.description.length > 60 ? '…' : '') : undefined"
                      :title="store.name ?? ''"
                      :to="`/stores/${store.id}`"
                      class="px-2 mb-1"
                      rounded="lg"
                  >
                    <template #prepend>
                      <v-icon color="primary" size="20">mdi:store</v-icon>
                    </template>
                  </v-list-item>
                </v-list>
              </template>
              <p v-else class="text-body-2 text-medium-emphasis font-italic">{{ t('home.dashboard.noStores') }}</p>
            </v-card-text>
            <v-card-actions class="px-6 pb-4">
              <v-btn append-icon="mdi:arrow-right" class="text-none font-weight-bold px-0" color="primary" to="/stores"
                     variant="text">
                {{ t('home.exploreStores') }}
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>

        <!-- Recent Tips -->
        <v-col cols="12" md="4">
          <v-card class="glass-card h-100" elevation="0">
            <v-card-text class="pa-6">
              <div class="d-flex align-center ga-2 mb-4">
                <v-icon color="secondary">mdi:lightbulb-outline</v-icon>
                <span class="text-h6 font-weight-bold">{{ t('home.dashboard.recentTips') }}</span>
              </div>
              <template v-if="dashboardLoading">
                <v-skeleton-loader v-for="i in 3" :key="`ts-${i}`" class="mb-3" type="list-item-two-line"/>
              </template>
              <template v-else-if="recentTips.length">
                <v-list class="bg-transparent pa-0">
                  <v-list-item
                      v-for="tip in recentTips"
                      :key="tip.id"
                      :subtitle="tip.content ? tip.content.slice(0, 60) + (tip.content.length > 60 ? '…' : '') : undefined"
                      :title="tip.title ?? ''"
                      :to="`/tips/${tip.id}`"
                      class="px-2 mb-1"
                      rounded="lg"
                  >
                    <template #prepend>
                      <v-icon color="secondary" size="20">mdi:lightbulb</v-icon>
                    </template>
                  </v-list-item>
                </v-list>
              </template>
              <p v-else class="text-body-2 text-medium-emphasis font-italic">{{ t('home.dashboard.noTips') }}</p>
            </v-card-text>
            <v-card-actions class="px-6 pb-4">
              <v-btn append-icon="mdi:arrow-right" class="text-none font-weight-bold px-0" color="secondary" to="/tips"
                     variant="text">
                {{ t('home.getTips') }}
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>

        <!-- Recent Comments -->
        <v-col cols="12" md="4">
          <v-card class="glass-card h-100" elevation="0">
            <v-card-text class="pa-6">
              <div class="d-flex align-center ga-2 mb-4">
                <v-icon color="success">mdi:comment-outline</v-icon>
                <span class="text-h6 font-weight-bold">{{ t('home.dashboard.recentComments') }}</span>
              </div>
              <template v-if="dashboardLoading">
                <v-skeleton-loader v-for="i in 3" :key="`cs-${i}`" class="mb-3" type="list-item-two-line"/>
              </template>
              <template v-else-if="recentComments.length">
                <v-list class="bg-transparent pa-0">
                  <v-list-item
                      v-for="comment in recentComments"
                      :key="comment.id"
                      :to="commentContextMap[comment.id]?.route"
                      class="px-2 mb-1"
                      rounded="lg"
                  >
                    <template #prepend>
                      <v-icon color="success" size="20">mdi:comment</v-icon>
                    </template>
                    <template #title>
                      <span class="text-body-2">{{
                          comment.content ? comment.content.slice(0, 80) + (comment.content.length > 80 ? '…' : '') : ''
                        }}</span>
                    </template>
                    <template v-if="commentContextMap[comment.id]" #subtitle>
                      <span class="text-caption text-medium-emphasis">
                        {{ t('home.dashboard.commentOn') }}
                        <span class="text-primary font-weight-medium">{{ commentContextMap[comment.id].title }}</span>
                      </span>
                    </template>
                  </v-list-item>
                </v-list>
              </template>
              <p v-else class="text-body-2 text-medium-emphasis font-italic">{{ t('home.dashboard.noComments') }}</p>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </template>

  <!-- ── GUEST LANDING PAGE ─────────────────────────────────────── -->
  <template v-else>
    <div class="min-h-screen relative">
      <v-container class="pa-0 relative z-10" fluid>
        <div class="hero-content py-16 px-4 text-center">
          <v-container>
            <h1 class="text-h2 font-weight-black mb-4 animate-fade-in tracking-tight">
              {{ t('home.heroTitle') }} <span class="text-primary">{{ t('home.heroHighlight') }}</span>
            </h1>
            <p class="text-h6 text-medium-emphasis mb-8 mx-auto animate-fade-in-delay" style="max-width: 600px;">
              {{ t('home.heroSubtitle') }}
            </p>
            <div class="d-flex justify-center flex-wrap gap-4 animate-fade-in-delay-2">
              <v-btn class="text-none font-weight-bold mb-2 px-8" color="primary" elevation="8" rounded="xl"
                     size="large"
                     to="/stores">
                {{ t('home.exploreStores') }}
              </v-btn>
              <v-btn class="text-none font-weight-bold ml-sm-4 mb-2 px-8" rounded="xl" size="large" to="/tips"
                     variant="outlined">
                {{ t('home.getTips') }}
              </v-btn>
            </div>
          </v-container>
        </div>
      </v-container>

      <v-container class="py-16 relative z-10">
        <v-row>
          <v-col cols="12" md="3">
            <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
              <div class="feature-icon-wrapper mb-6">
                <v-icon color="primary" size="36">mdi:web</v-icon>
              </div>
              <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureStoresTitle') }}</h2>
              <p class="text-medium-emphasis mb-4">{{ t('home.featureStoresDesc') }}</p>
              <v-spacer/>
              <v-btn append-icon="mdi:arrow-right" class="px-0 text-none font-weight-bold" color="primary" to="/stores"
                     variant="text">
                {{ t('home.featureStoresCta') }}
              </v-btn>
            </v-card>
          </v-col>
          <v-col cols="12" md="3">
            <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
              <div class="feature-icon-wrapper mb-6 secondary">
                <v-icon color="secondary" size="36">mdi:lightbulb</v-icon>
              </div>
              <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureTipsTitle') }}</h2>
              <p class="text-medium-emphasis mb-4">{{ t('home.featureTipsDesc') }}</p>
              <v-spacer/>
              <v-btn append-icon="mdi:arrow-right" class="px-0 text-none font-weight-bold" color="secondary" to="/tips"
                     variant="text">
                {{ t('home.featureTipsCta') }}
              </v-btn>
            </v-card>
          </v-col>
          <v-col cols="12" md="3">
            <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
              <div class="feature-icon-wrapper mb-6 warning">
                <v-icon color="warning" size="36">mdi:newspaper-variant-outline</v-icon>
              </div>
              <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureNewsTitle') }}</h2>
              <p class="text-medium-emphasis mb-4">{{ t('home.featureNewsDesc') }}</p>
              <v-spacer/>
              <v-btn append-icon="mdi:arrow-right" class="px-0 text-none font-weight-bold" color="warning" to="/news"
                     variant="text">
                {{ t('home.featureNewsCta') }}
              </v-btn>
            </v-card>
          </v-col>
          <v-col cols="12" md="3">
            <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
              <div class="feature-icon-wrapper mb-6 success">
                <v-icon color="success" size="36">mdi:account-group</v-icon>
              </div>
              <h2 class="text-h5 font-weight-bold mb-3">{{ t('home.featureCommunityTitle') }}</h2>
              <p class="text-medium-emphasis mb-4">{{ t('home.featureCommunityDesc') }}</p>
              <v-spacer/>
              <v-btn append-icon="mdi:arrow-right" class="px-0 text-none font-weight-bold" color="success"
                     variant="text">
                {{ t('home.featureCommunityCta') }}
              </v-btn>
            </v-card>
          </v-col>
        </v-row>
      </v-container>
    </div>
  </template>
</template>

<style scoped>
.news-preview-md :deep(h1),
.news-preview-md :deep(h2),
.news-preview-md :deep(h3) {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.news-preview-md :deep(p) {
  margin-bottom: 0.5rem;
}

.news-preview-md :deep(ul),
.news-preview-md :deep(ol) {
  padding-left: 1.25rem;
  margin-bottom: 0.5rem;
}

.hero-content {
  position: relative;
}

.animate-fade-in {
  animation: fadeIn 0.8s ease-out forwards;
}

.animate-fade-in-delay {
  opacity: 0;
  animation: fadeIn 0.8s ease-out 0.2s forwards;
}

.animate-fade-in-delay-2 {
  opacity: 0;
  animation: fadeIn 0.8s ease-out 0.4s forwards;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.feature-icon-wrapper {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.feature-icon-wrapper.secondary {
  background: rgba(var(--v-theme-secondary), 0.1);
  border: 1px solid rgba(var(--v-theme-secondary), 0.2);
}

.feature-icon-wrapper.warning {
  background: rgba(var(--v-theme-warning), 0.1);
  border: 1px solid rgba(var(--v-theme-warning), 0.2);
}

.feature-icon-wrapper.success {
  background: rgba(var(--v-theme-success), 0.1);
  border: 1px solid rgba(var(--v-theme-success), 0.2);
}
</style>
