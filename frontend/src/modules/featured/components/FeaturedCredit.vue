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
const crTo = computed(() => (resolved.value.username ? `/profile/@${resolved.value.username}` : ''))
</script>

<template>
  <!-- Root is a `div` for the surrounding `dl`; nothing renders (no orphan label) without a name or handle. -->
  <div v-if="displayName" class="featured-credit-row">
    <dt>{{ label }}</dt>
    <dd class="featured-credit">
      <span class="featured-credit__name">{{ displayName }}</span>
      <span class="featured-credit__links">
        <router-link
            v-if="crTo"
            :aria-label="t('featured.links.cosplayResources', {name: displayName})"
            :to="crTo"
            class="featured-credit__link"
            data-testid="featured-link-cr"
        >
          <CrIcon/>
        </router-link>
        <a
            v-if="resolved.instagram"
            :aria-label="t('featured.links.instagram', {name: displayName})"
            :href="instagramProfileUrl(resolved.instagram)"
            class="featured-credit__link"
            data-testid="featured-link-instagram"
            rel="noopener noreferrer"
            target="_blank"
        >
          <v-icon size="20">mdi:instagram</v-icon>
        </a>
      </span>
    </dd>
  </div>
</template>

<style scoped>
.featured-credit-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.featured-credit-row dt {
  flex: none;
}

.featured-credit {
  margin: 0;
  color: var(--color-ink);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
  min-width: 0;
}

.featured-credit__name {
  overflow-wrap: anywhere;
}

.featured-credit__links {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.featured-credit__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 28px;
  color: var(--color-ink);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  background: var(--color-surface-raised);
  text-decoration: none;
}

.featured-credit__link:hover {
  color: var(--color-accent-strong);
  border-color: var(--color-accent);
}

@media (pointer: coarse) {
  .featured-credit__link {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
