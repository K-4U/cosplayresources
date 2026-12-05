<script lang="ts" setup>
import {ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import StoreAddressFields from '@/modules/stores/components/StoreAddressFields.vue'
import {emptyAddressDraft, houseNumberOf, isCompleteAddress, type AddressDraft} from '@/modules/stores/utils/addressDraft'
import {formatBranchAddress, parseBranchAddress} from '@/modules/stores/utils/branchAddress'

/**
 * The input of the `locations` suggestion: the address of a shop this store has that is not on its page yet. The value it
 * writes is the one text `branchAddress.ts` defines, empty until the postcode and the number are complete. The server looks
 * the address up and refuses one it cannot find or already has; the lookup shown here is the same one the owner's form uses.
 */
const value = defineModel<string>({required: true})

const {t} = useI18n()

const parsed = parseBranchAddress(value.value)
const draft = ref<AddressDraft>(parsed ? {postcode: parsed.postcode, houseNumber: String(parsed.houseNumber), addition: parsed.addition} : emptyAddressDraft())

watch(draft, next => {
  value.value = isCompleteAddress(next) ? formatBranchAddress({postcode: next.postcode, houseNumber: houseNumberOf(next)!, addition: next.addition}) : ''
}, {deep: true})
</script>

<template>
  <div>
    <p class="m-0 mb-3 text-sm text-medium-emphasis">{{ t('stores.feedback.locations.hint') }}</p>
    <StoreAddressFields v-model="draft" :show-errors="!!(draft.postcode || draft.houseNumber)"/>
  </div>
</template>
