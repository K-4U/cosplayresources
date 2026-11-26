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

// Overlay variant: title on one line, credits on one line; long names ellipsise but the link icons never get clipped.
// Credits share the line equally, so a long name in one cannot push the other (or its link icons) out of view, and the
// role label gives way before the link icons do. The `featured-credit*` hooks come from FeaturedCredit.
const titleClampedClass = 'line-clamp-1'
const creditsClass = 'flex-wrap'
const creditsClampedClass =
    'flex-nowrap overflow-hidden [&_.featured-credit-row]:flex-[1_1_0] [&_.featured-credit]:min-w-0 [&_.featured-credit]:flex-nowrap [&_.featured-credit-name]:min-w-0 [&_.featured-credit-name]:truncate [&_.featured-credit-row_dt]:min-w-0 [&_.featured-credit-row_dt]:flex-[0_1_auto] [&_.featured-credit-row_dt]:truncate [&_.featured-credit-links]:flex-none'
const linkClass =
    'inline-flex min-h-[28px] min-w-[28px] flex-none items-center justify-center rounded-full border border-line-strong bg-surface text-on-surface no-underline hover:border-primary hover:text-primary-darken-1 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px]'
</script>

<template>
  <div class="flex items-start justify-between gap-2 bg-surface text-on-surface" data-testid="featured-caption">
    <div class="min-w-0 flex-auto">
      <p v-if="hasTitle" :class="clamped ? titleClampedClass : ''" class="m-0 mb-1 text-sm font-bold">
        <span v-if="character">{{ character }}</span>
        <span v-if="character && eventYear" aria-hidden="true" class="mx-2 text-on-surface/60">·</span>
        <span v-if="eventYear" :class="character ? 'font-normal text-on-surface/60' : ''">{{ eventYear }}</span>
      </p>
      <dl :class="clamped ? creditsClampedClass : creditsClass" class="m-0 flex gap-x-4 gap-y-1 text-xs text-on-surface/60">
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
        :class="linkClass"
        data-testid="featured-post-link"
        rel="noopener noreferrer"
        target="_blank"
    >
      <v-icon size="20">mdi:instagram</v-icon>
    </a>
  </div>
</template>
