<script setup lang="ts">
</script>

<template>
  <div class="min-h-screen relative">
    <!-- Hero Section -->
    <v-container fluid class="pa-0 relative z-10">
      <div class="hero-content py-16 px-4 text-center">
        <v-container>
          <v-chip color="primary" variant="tonal" class="mb-6 animate-fade-in" size="small">
            Trusted by 5,000+ Cosplayers
          </v-chip>
          <h1 class="text-h2 font-weight-black mb-4 animate-fade-in tracking-tight">
            Elevate Your <span class="text-primary">Cosplay</span>
          </h1>
          <p class="text-h6 text-medium-emphasis mb-8 mx-auto animate-fade-in-delay" style="max-width: 600px;">
            Your centralized hub for tools, materials, and community wisdom. 
            Find everything you need for your next masterpiece.
          </p>
          <div class="d-flex justify-center flex-wrap gap-4 animate-fade-in-delay-2">
            <v-btn color="primary" size="large" to="/resources" class="text-none font-weight-bold mb-2 px-8" rounded="xl" elevation="8">
              Explore Resources
            </v-btn>
            <v-btn variant="outlined" size="large" to="/tips" class="text-none font-weight-bold ml-sm-4 mb-2 px-8" rounded="xl">
              Get Tips
            </v-btn>
          </div>
        </v-container>
      </div>
    </v-container>

    <!-- Features Section -->
    <v-container class="py-16 relative z-10">
      <v-row>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6">
              <v-icon color="primary" size="36">mdi-web</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">Resource Database</h2>
            <p class="text-medium-emphasis mb-4">
              A curated list of stores for wigs, lenses, fabrics, and specialized tools.
            </p>
            <v-spacer></v-spacer>
            <v-btn variant="text" color="primary" append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold">
              Browse stores
            </v-btn>
          </v-card>
        </v-col>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6 secondary">
              <v-icon color="secondary" size="36">mdi-lightbulb</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">Tips & Tricks</h2>
            <p class="text-medium-emphasis mb-4">
              Expert advice and community guides to help you overcome any crafting challenge.
            </p>
            <v-spacer></v-spacer>
            <v-btn variant="text" color="secondary" append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold">
              Read guides
            </v-btn>
          </v-card>
        </v-col>
        <v-col cols="12" md="4">
          <v-card class="glass-card pa-8 h-100 d-flex flex-column" elevation="0">
            <div class="feature-icon-wrapper mb-6 success">
              <v-icon color="success" size="36">mdi-account-group</v-icon>
            </div>
            <h2 class="text-h5 font-weight-bold mb-3">Community Driven</h2>
            <p class="text-medium-emphasis mb-4">
              Voted and reviewed by cosplayers like you to ensure the best quality information.
            </p>
            <v-spacer></v-spacer>
            <v-btn variant="text" color="success" append-icon="mdi-arrow-right" class="px-0 text-none font-weight-bold">
              Join community
            </v-btn>
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>

<style scoped>
.hero-content {
  position: relative;
}

.animate-fade-in {
  animation: fadeIn 0.8s ease-out forwards;
}

.animate-fade-in-delay {
  opacity: 0;
  animation: fadeIn 0.8s ease-out 0.2s forwards;
}

.animate-fade-in-delay-2 {
  opacity: 0;
  animation: fadeIn 0.8s ease-out 0.4s forwards;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.feature-icon-wrapper {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
}

.feature-icon-wrapper.secondary {
  background: rgba(var(--v-theme-secondary), 0.1);
  border: 1px solid rgba(var(--v-theme-secondary), 0.2);
}

.feature-icon-wrapper.success {
  background: rgba(var(--v-theme-success), 0.1);
  border: 1px solid rgba(var(--v-theme-success), 0.2);
}
</style>
