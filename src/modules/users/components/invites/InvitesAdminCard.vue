<script lang="ts" setup>
import {useI18n} from 'vue-i18n'

/** The /admin hub card of the invites page: a plain `adminCard`, listed by the module only while the closed beta runs. */
const {t} = useI18n()
</script>

<template>
  <v-card :title="t('admin.invites.title')" class="h-full" prepend-icon="mdi:ticket-confirmation-outline" to="/admin/users/invites">
    <v-card-text>{{ t('admin.invites.description') }}</v-card-text>
  </v-card>
</template>
