<script lang="ts" setup>
import type {Schema} from '../../../../amplify/data/resource'
import {useRouter} from 'vue-router'
import {getAssetUrl} from '../../../utils/assetUrl'

const router = useRouter()

defineProps<{
  stores: Schema['Store']['type'][]
  voteCounts: Record<string, number>
  commentCounts: Record<string, number>
  tags?: Schema['StoreTag']['type'][]
  favouriteIds?: Set<string>
}>()
</script>

<template>
  <div class="d-flex flex-column ga-4">
    <v-card
        v-for="store in stores"
        :key="store.id"
        :class="['glass-card store-list-item', favouriteIds?.has(store.id) ? 'store-favourite' : '']"
        elevation="0"
        style="cursor: pointer"
        variant="flat"
        @click="router.push(`/stores/${store.id}`)"
    >
      <div class="d-flex align-stretch">
        <!-- Screenshot thumbnail -->
        <div class="store-thumb flex-shrink-0">
          <v-img
              v-if="store.screenshotKey"
              :src="getAssetUrl(store.screenshotKey)"
              class="h-100 w-100"
              cover
          >
            <template #error>
              <div class="d-flex align-center justify-center fill-height">
                <v-icon color="primary" size="24">mdi:web</v-icon>
              </div>
            </template>
          </v-img>
          <div v-else class="d-flex align-center justify-center fill-height">
            <v-icon color="primary" size="24">mdi:web</v-icon>
          </div>
        </div>

        <!-- Content -->
        <div class="flex-grow-1 min-w-0 pa-5 d-flex flex-column justify-space-between">
          <div>
            <div class="d-flex align-center ga-2">
              <span class="font-weight-bold text-subtitle-1 flex-grow-1">{{ store.name }}</span>
              <v-icon v-if="favouriteIds?.has(store.id)" color="error" size="14">mdi:heart</v-icon>
            </div>
            <div v-if="store.url" class="d-flex align-center gap-1 mb-2">
              <img
                  v-if="store.faviconUrl"
                  :alt="store.name ?? ''"
                  :src="store.faviconUrl"
                  class="favicon-img"
                  @error="($event.target as HTMLImageElement).style.display = 'none'"
              />
              <v-icon v-else color="medium-emphasis" size="13">mdi:web</v-icon>
              <span class="text-primary text-caption">{{ store.url }}</span>
            </div>
            <p v-if="store.description" class="text-medium-emphasis text-body-2 store-desc-clamp">
              {{ store.description }}
            </p>
          </div>

          <!-- Tags row -->
          <div v-if="tags?.length && store.tagIds?.length" class="d-flex flex-wrap ga-1 mt-2">
            <v-chip
                v-for="(tagId, index) in store.tagIds.filter(Boolean)"
                :key="tagId || index"
                :color="tags.find(t => t.id === tagId)?.color || undefined"
                size="x-small"
                variant="tonal"
            >{{ tags.find(t => t.id === tagId)?.name }}
            </v-chip>
          </div>

          <!-- Stats row -->
          <div class="d-flex align-center ga-4 mt-3">
            <div class="d-flex align-center ga-1">
              <v-icon
                  :color="(voteCounts[store.id] ?? 0) > 0 ? 'success' : (voteCounts[store.id] ?? 0) < 0 ? 'error' : 'medium-emphasis'"
                  size="16">mdi:arrow-up-bold
              </v-icon>
              <span
                  :class="(voteCounts[store.id] ?? 0) > 0 ? 'text-success' : (voteCounts[store.id] ?? 0) < 0 ? 'text-error' : 'text-medium-emphasis'"
                  class="text-h6 font-weight-black"
              >{{ voteCounts[store.id] ?? 0 }}</span>
            </div>
            <div class="d-flex align-center ga-1 text-medium-emphasis">
              <v-icon size="14">mdi:comment-outline</v-icon>
              <span class="text-body-2">{{ commentCounts[store.id] ?? 0 }}</span>
            </div>
          </div>
        </div>

        <!-- External link — stops propagation so it does not navigate to detail -->
        <div class="d-flex align-center pr-4 flex-shrink-0">
          <v-btn
              v-if="store.url"
              :href="store.url"
              color="medium-emphasis"
              icon="mdi:open-in-new"
              size="small"
              target="_blank"
              variant="text"
              @click.stop
          />
        </div>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.store-desc-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.store-thumb {
  width: 180px;
  min-height: 120px;
  background: rgba(var(--v-theme-primary), 0.08);
  border-radius: 12px 0 0 12px;
  overflow: hidden;
  flex-shrink: 0;
}

.store-list-item {
  transition: transform 0.15s ease;
  overflow: hidden;
}

.store-list-item:hover {
  transform: translateX(4px);
}

.store-favourite {
  border: 1px solid rgba(var(--v-theme-error), 0.35) !important;
}

.favicon-img {
  width: 13px;
  height: 13px;
  object-fit: contain;
  border-radius: 2px;
  flex-shrink: 0;
}
</style>
