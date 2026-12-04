<script lang="ts" setup>
import {useId} from 'vue'
import type {LegalSectionData} from '@/composables/useLegalDocument'
import LegalTable from '@/components/legal/LegalTable.vue'
import LegalText from '@/components/legal/LegalText.vue'

/** One titled section of a legal page: paragraphs, a bullet list, a table, then closing paragraphs. */
defineProps<{ section: LegalSectionData }>()

const headingId = useId()
</script>

<template>
  <section :aria-labelledby="headingId" class="py-6 first:pt-0 last:pb-0">
    <h2 :id="headingId" class="m-0 mb-3 text-xl font-heading font-bold">{{ section.title }}</h2>

    <div class="flex flex-col gap-3">
      <p v-for="(paragraph, index) in section.paragraphs" :key="`p${index}`" class="m-0 max-w-[70ch] text-base leading-relaxed">
        <LegalText :text="paragraph"/>
      </p>

      <ul v-if="section.items.length" class="m-0 flex max-w-[70ch] list-disc flex-col gap-2 pl-6 text-base leading-relaxed">
        <li v-for="(item, index) in section.items" :key="`i${index}`">
          <LegalText :text="item"/>
        </li>
      </ul>

      <LegalTable v-if="section.table" :table="section.table" class="my-1"/>

      <p v-for="(paragraph, index) in section.after" :key="`a${index}`" class="m-0 max-w-[70ch] text-base leading-relaxed">
        <LegalText :text="paragraph"/>
      </p>
    </div>
  </section>
</template>
