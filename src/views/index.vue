<script setup lang="ts">
</script>

<template>
  <v-container>
    <v-row>
      <v-col cols="12">
        <v-card class="pa-4">
          <v-card-title class="text-h4">Welcome to Cosplay Resources</v-card-title>
          <v-card-text>
            <p>Your centralized hub for cosplayers to find tools, materials, and advice.</p>
            <v-row class="mt-4">
              <v-col cols="12" md="6">
                <v-card variant="outlined" to="/resources">
                  <v-card-item prepend-icon="mdi-web">
                    <v-card-title>Website Database</v-card-title>
                    <v-card-subtitle>Find stores for wigs, lenses, fabrics and more.</v-card-subtitle>
                  </v-card-item>
                </v-card>
              </v-col>
              <v-col cols="12" md="6">
                <v-card variant="outlined" to="/tips">
                  <v-card-item prepend-icon="mdi-lightbulb">
                    <v-card-title>Tips & Tricks</v-card-title>
                    <v-card-subtitle>Guides and advice for your next project.</v-card-subtitle>
                  </v-card-item>
                </v-card>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
