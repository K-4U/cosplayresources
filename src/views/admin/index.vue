<script setup lang="ts">
// Basic dashboard for Admin
</script>

<template>
  <v-container>
    <h1 class="text-h4 mb-6">Admin Dashboard</h1>
    <v-row>
      <v-col cols="12" md="6">
        <v-card to="/admin/users" prepend-icon="mdi-account-group" title="User Management">
          <v-card-text>Manage user roles, permissions, and activity.</v-card-text>
        </v-card>
      </v-col>
      <v-col cols="12" md="6">
        <v-card to="/admin/content" prepend-icon="mdi-folder-cog" title="Content Management">
          <v-card-text>Manage categories and resource entries.</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
