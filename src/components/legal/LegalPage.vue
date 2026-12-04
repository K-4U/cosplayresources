<script lang="ts" setup>
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '@/components/layout/AppBreadcrumbs.vue'
import PageTitle from '@/components/layout/PageTitle.vue'
import LegalSection from '@/components/legal/LegalSection.vue'
import LegalText from '@/components/legal/LegalText.vue'
import {LAST_UPDATED} from '@/config/legal'
import {type LegalDocKey, useLegalDocument} from '@/composables/useLegalDocument'
import {formatDate} from '@/utils/dateFormat'

/**
 * A static legal page (privacy, terms, cookies, about), rendered from `legal.<doc>` in the locale files. The default
 * slot is placed at the end of the card, for a closing action.
 */
const props = defineProps<{ doc: LegalDocKey }>()

const {t} = useI18n()
const legal = useLegalDocument(props.doc)

const breadcrumbs = computed(() => [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: legal.value.title, disabled: true},
])
</script>

<template>
  <v-container>
    <AppBreadcrumbs :items="breadcrumbs"/>

    <header class="mb-6">
      <PageTitle :title="legal.title"/>
      <p class="m-0 mt-1 text-sm text-medium-emphasis">
        {{ t('legal.common.lastUpdated', {date: formatDate(LAST_UPDATED)}) }}
      </p>
    </header>

    <v-card class="p-6 md:p-8">
      <p v-if="legal.intro" class="m-0 mb-6 max-w-[70ch] text-base leading-relaxed">
        <LegalText :text="legal.intro"/>
      </p>

      <div class="divide-y divide-line">
        <LegalSection v-for="(section, index) in legal.sections" :key="index" :section="section"/>
      </div>

      <div v-if="$slots.default" class="mt-6 border-t border-line pt-6">
        <slot/>
      </div>
    </v-card>
  </v-container>
</template>
