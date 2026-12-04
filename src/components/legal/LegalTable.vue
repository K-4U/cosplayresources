<script lang="ts" setup>
import type {LegalTableData} from '@/composables/useLegalDocument'
import LegalText from '@/components/legal/LegalText.vue'

/**
 * A table of facts. From `md` it is a real table (caption, column headers, the first cell of a row as its row header).
 * On phones it is a list of small cards with the same words, so nothing scrolls sideways; only one of the two is
 * ever shown, so a screen reader reads the content once.
 */
defineProps<{ table: LegalTableData }>()
</script>

<template>
  <div>
    <table class="hidden w-full border-collapse text-left text-base md:table">
      <caption class="pb-3 text-left text-sm text-medium-emphasis">{{ table.caption }}</caption>
      <thead>
      <tr>
        <th
            v-for="column in table.columns"
            :key="column"
            class="border-b-2 border-dashed border-line px-3 py-2 text-left text-xs font-bold tracking-wider text-medium-emphasis uppercase"
            scope="col"
        >{{ column }}
        </th>
      </tr>
      </thead>
      <tbody>
      <tr v-for="row in table.rows" :key="row[0]" class="border-b border-line last:border-b-0">
        <template v-for="(cell, index) in row" :key="index">
          <th v-if="index === 0" class="px-3 py-3 text-left align-top font-bold" scope="row">
            <LegalText :text="cell"/>
          </th>
          <td v-else class="px-3 py-3 align-top">
            <LegalText :text="cell"/>
          </td>
        </template>
      </tr>
      </tbody>
    </table>

    <div class="md:hidden">
      <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ table.caption }}</p>
      <ul :aria-label="table.caption" class="m-0 flex list-none flex-col gap-3 p-0">
        <li v-for="row in table.rows" :key="row[0]" class="rounded-lg border border-line bg-background/40 p-4 break-words">
          <p class="m-0 mb-3 text-base font-bold">
            <LegalText :text="row[0]!"/>
          </p>
          <dl class="m-0 flex flex-col gap-3">
            <div v-for="(cell, index) in row.slice(1)" :key="index">
              <dt class="text-xs font-bold tracking-wider text-medium-emphasis uppercase">{{ table.columns[index + 1] }}</dt>
              <dd class="m-0 mt-0.5 text-base">
                <LegalText :text="cell"/>
              </dd>
            </div>
          </dl>
        </li>
      </ul>
    </div>
  </div>
</template>
