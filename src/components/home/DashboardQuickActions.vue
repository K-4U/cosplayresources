<script lang="ts" setup>
import {useI18n} from 'vue-i18n'
import {Can} from '@casl/vue'
import DashboardReviewAction from './DashboardReviewAction.vue'

const {t} = useI18n()
</script>

<template>
  <div class="mt-6 flex flex-wrap gap-3" data-testid="dashboard-quick-actions">
    <Can a="Store" I="create">
      <v-btn color="primary" prepend-icon="mdi:store-plus-outline" to="/stores/add">{{ t('home.dashboard.actions.addStore') }}</v-btn>
    </Can>
    <Can a="Tip" I="create">
      <v-btn color="secondary" prepend-icon="mdi:lightbulb-on-outline" to="/tips/add">{{ t('home.dashboard.actions.addTip') }}</v-btn>
    </Can>
    <Can a="Feedback" I="review">
      <DashboardReviewAction/>
    </Can>
  </div>
</template>
