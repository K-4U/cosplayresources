<script setup lang="ts">
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
import { useRouter } from 'vue-router'
import { Hub } from 'aws-amplify/utils'
import { onMounted, onBeforeUnmount } from 'vue'

const router = useRouter()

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
        <authenticator>
          <template v-slot="{ user }">
            <v-card v-if="user" class="pa-4 text-center">
              <v-card-title>You are already signed in!</v-card-title>
              <v-card-actions>
                <v-btn block color="primary" to="/">Go Home</v-btn>
              </v-card-actions>
            </v-card>
          </template>
        </authenticator>
      </v-col>
    </v-row>
  </v-container>
</template>
