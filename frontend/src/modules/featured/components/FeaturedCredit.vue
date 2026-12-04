<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useProfileCache} from '@/composables/useProfileCache'
import {instagramProfileUrl, resolveFeaturedCredit} from '@/utils/featured'
import type {FeaturedCreditRecord} from '@/modules/featured/types'
import CrIcon from '@/modules/featured/components/CrIcon.vue'

const props = defineProps<{
  credit: FeaturedCreditRecord
  /** Visible role label ("Cosplayer", "Photographer"). Rendered as `dt` together with the `dd`, and only when the credit resolves to something. */
  label: string
}>()

const {t} = useI18n()

// Members: resolve the live profile (nickname / username / Instagram) instead of trusting the stored snapshot.
const {profile} = useProfileCache(() => props.credit.userId)
const resolved = computed(() => resolveFeaturedCredit(props.credit, profile.value))
const displayName = computed(() => resolved.value.name || resolved.value.instagram)
// Standard bordered icon button, sized like the carousel buttons (44px on touch screens).
const linkClass = 'size-7! min-w-0! flex-none pointer-coarse:size-11!'
const crTo = computed(() => (resolved.value.username ? `/profile/@${resolved.value.username}` : ''))
</script>

<template>
  <!-- Root is a `div` for the surrounding `dl`; nothing renders (no orphan label) without a name or handle.
       The `featured-credit*` classes are marker hooks: FeaturedCaption targets them in its overlay variant. -->
  <div v-if="displayName" class="featured-credit-row flex min-w-0 items-center gap-2">
    <dt class="flex-none">{{ label }}</dt>
    <dd class="featured-credit m-0 inline-flex min-w-0 flex-wrap items-center gap-1 text-on-surface">
      <span class="featured-credit-name wrap-anywhere">{{ displayName }}</span>
      <span class="featured-credit-links inline-flex items-center gap-1">
        <v-btn
            v-if="crTo"
            :aria-label="t('featured.links.cosplayResources', {name: displayName})"
            :class="linkClass"
            :to="crTo"
            data-testid="featured-link-cr"
            icon
            size="x-small"
        >
          <CrIcon/>
        </v-btn>
        <v-btn
            v-if="resolved.instagram"
            :aria-label="t('featured.links.instagram', {name: displayName})"
            :class="linkClass"
            :href="instagramProfileUrl(resolved.instagram)"
            data-testid="featured-link-instagram"
            icon
            rel="noopener noreferrer"
            size="x-small"
            target="_blank"
        >
          <v-icon size="20">mdi:instagram</v-icon>
        </v-btn>
      </span>
    </dd>
  </div>
</template>
