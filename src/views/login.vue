<script setup lang="ts">
import {Authenticator} from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import {useRouter} from 'vue-router'
import {Hub} from 'aws-amplify/utils'
import {onBeforeUnmount, onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import AppBreadcrumbs from '../components/AppBreadcrumbs.vue'

const {t} = useI18n()
const router = useRouter()

const breadcrumbs = [
  {title: t('breadcrumbs.home'), to: '/'},
  {title: t('auth.breadcrumb'), disabled: true}
]

let hubListener: any = null

onMounted(() => {
  hubListener = Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signedIn') {
      router.push('/')
    }
  })
})

onBeforeUnmount(() => {
  if (hubListener) hubListener()
})
</script>

<template>
  <v-container class="fill-height">
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="6" lg="4">
        <AppBreadcrumbs :items="breadcrumbs"/>
        <authenticator>
          <template v-slot="{ user }">
            <v-card v-if="user" class="glass-card pa-4 text-center" elevation="0">
              <v-card-title>{{ t('auth.alreadySignedIn') }}</v-card-title>
              <v-card-actions>
                <v-btn block color="primary" rounded="xl" to="/">{{ t('auth.goHome') }}</v-btn>
              </v-card-actions>
            </v-card>
          </template>
        </authenticator>
      </v-col>
    </v-row>
  </v-container>
</template>
