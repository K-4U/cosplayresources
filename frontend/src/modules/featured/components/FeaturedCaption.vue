<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {normalizeInstagramPostUrl} from '@/utils/featured'
import type {FeaturedCosplayRecord} from '@/modules/featured/types'
import FeaturedCredit from '@/modules/featured/components/FeaturedCredit.vue'

const props = defineProps<{
  slide: FeaturedCosplayRecord
  /** Overlay variant: at most two lines (title line + credits line); names ellipsise, link icons stay visible. */
  clamped?: boolean
}>()

const {t} = useI18n()

const eventYear = computed(() => {
  const event = props.slide.event?.trim()
  const year = props.slide.year
  if (event && year) return t('featured.caption.eventYear', {event, year})
  return event || (year ? String(year) : '')
})
const character = computed(() => props.slide.character?.trim() ?? '')
const hasTitle = computed(() => !!character.value || !!eventYear.value)
const postUrl = computed(() => normalizeInstagramPostUrl(props.slide.instagramPostUrl))
</script>

<template>
  <div :class="{'featured-caption--clamped': clamped}" class="featured-caption" data-testid="featured-caption">
    <div class="featured-caption__text">
      <p v-if="hasTitle" class="featured-caption__title text-title-small font-weight-bold">
        <span v-if="character">{{ character }}</span>
        <span v-if="character && eventYear" aria-hidden="true" class="featured-caption__sep">·</span>
        <span v-if="eventYear" :class="{'featured-caption__event': !!character}">{{ eventYear }}</span>
      </p>
      <dl class="featured-caption__credits text-body-small">
        <!-- Each credit renders its own label and drops out entirely when it has neither a name nor a handle. -->
        <FeaturedCredit
            :credit="slide.cosplayer"
            :label="t('featured.caption.cosplayer')"
            data-testid="featured-credit-cosplayer"
        />
        <FeaturedCredit
            v-if="slide.photographer"
            :credit="slide.photographer"
            :label="t('featured.caption.photographer')"
            data-testid="featured-credit-photographer"
        />
      </dl>
    </div>
    <a
        v-if="postUrl"
        :aria-label="t('featured.links.photoOnInstagram')"
        :href="postUrl"
        class="featured-caption__post"
        data-testid="featured-post-link"
        rel="noopener noreferrer"
        target="_blank"
    >
      <v-icon size="20">mdi:instagram</v-icon>
    </a>
  </div>
</template>

<style scoped>
.featured-caption {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  background: var(--color-surface-raised);
  color: var(--color-ink);
}

.featured-caption__text {
  min-width: 0;
  flex: 1 1 auto;
}

.featured-caption__title {
  margin: 0 0 var(--space-1);
}

.featured-caption__sep {
  margin-inline: var(--space-2);
  color: var(--color-ink-muted);
}

.featured-caption__event {
  font-weight: 400;
  color: var(--color-ink-muted);
}

.featured-caption__credits {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-3);
  row-gap: var(--space-1);
  margin: 0;
  color: var(--color-ink-muted);
}

.featured-caption__credits :deep(.featured-credit) {
  color: var(--color-ink);
}

/* Overlay: title on one line, credits on one line; long names ellipsise but the link icons never get clipped. */
.featured-caption--clamped .featured-caption__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  overflow: hidden;
}

.featured-caption--clamped .featured-caption__credits {
  flex-wrap: nowrap;
  overflow: hidden;
}

/* Credits share the line equally, so a long name in one cannot push the other (or its link icons) out of view. */
.featured-caption--clamped .featured-caption__credits :deep(.featured-credit-row) {
  flex: 1 1 0;
}

.featured-caption--clamped .featured-caption__credits :deep(.featured-credit) {
  flex-wrap: nowrap;
  min-width: 0;
}

.featured-caption--clamped .featured-caption__credits :deep(.featured-credit__name) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The role label gives way before the link icons do. */
.featured-caption--clamped .featured-caption__credits :deep(.featured-credit-row dt) {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.featured-caption--clamped .featured-caption__credits :deep(.featured-credit__links) {
  flex: none;
}

.featured-caption__post {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-width: 28px;
  min-height: 28px;
  color: var(--color-ink);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  background: var(--color-surface-raised);
  text-decoration: none;
}

.featured-caption__post:hover {
  color: var(--color-accent-strong);
  border-color: var(--color-accent);
}

@media (pointer: coarse) {
  .featured-caption__post {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
