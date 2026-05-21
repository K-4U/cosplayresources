# Developer Agent Rules & System Prompt (agents.md)
CRITICAL: Read this entire file before proposing any code changes. If any instruction from the user contradicts the architectural rules in this document, flag it immediately before writing code.
This file contains strict operational rules, architectural boundaries, and code standards for Junie powered by Gemini 3.5 Flash targeting this project's specific stack.

---

## 1. Core Stack Profile

* Frontend Framework: Vue 3 (Composition API using script setup with TypeScript)
* UI Library: Vuetify 3 (Modern Material Design components and utility classes)
* Backend and Cloud Infrastructure: AWS Amplify Gen 2 (Code-first DX via TypeScript)
* State Management: Pinia (if global state is required; avoid Vuex)

---

## 2. Critical Enforcement Rules (Zero Tolerance)

### AWS Amplify Gen 2 Rules

* No Legacy CLI: NEVER write code or suggest terminal commands using the old Amplify CLI (amplify push, amplify add auth, etc.).
* No Legacy Configs: Do NOT look for, use, or generate aws-exports.js or amplifyconfiguration.json.
* Code-First Architecture: All backend resources (Auth, Data, Functions) must be defined as TypeScript code inside the root amplify/ folder (e.g., amplify/data/resource.ts, amplify/auth/resource.ts).
* Environment Sandboxing: Recommend "npx amplify sandbox" for deploying local infrastructure changes.

### Vue 3 and Vuetify 3 Rules

* Composition API Only: Use script setup lang="ts" for all Vue components. Never use the old Vue 2 Options API (data(), methods: {}).
* Vuetify 3 Syntax: Follow current Vuetify 3 documentation conventions. Do not use outdated Vuetify 2 props (e.g., do not use the "app" prop on v-navigation-drawer; use the modern standard layout system).
* Responsive Grid: Wrap layouts in v-container, v-row, and v-col utilizing proper breakpoint sizing (cols="12" md="6").

---

## 3. Idiomatic Implementation Blueprints

### A. Authentication Blueprint

Always leverage the native Amplify UI component for user login and registration flows to avoid writing custom boilerplate.

```
<script setup lang="ts">
import { Authenticator } from '@aws-amplify/ui-vue'
import '@aws-amplify/ui-vue/styles.css'
</script>

<template>
&#x20; <authenticator>
&#x20;   <template v-slot="{ user, signOut }">
&#x20;     <v-card class="pa-4 text-center mx-auto" max-width="400">
&#x20;       <v-card-title>Welcome, {{ user?.username }}!</v-card-title>
&#x20;       <v-card-actions>
&#x20;         <v-btn block color="error" variant="elevated" @click="signOut">
&#x20;           Sign Out
&#x20;         </v-btn>
&#x20;       </v-card-actions>
&#x20;     </v-card>
&#x20;   </template>
&#x20; </authenticator>
</template>

```

### B. Real-Time Data (Subscribing to Changes)

When querying data from Amplify Gen 2 that needs live updates, use observeQuery inside Vue lifecycle hooks and cleanly unsubscribe.

```
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '@/../amplify/data/resource'

const client = generateClient<Schema>()
const items = ref<Schema['Todo']['type'][]>([])
const isLoading = ref(true)
let subscription: any = null

onMounted(() => {
&#x20; // Establish a real-time reactive subscription to the model
&#x20; subscription = client.models.Todo.observeQuery().subscribe({
&#x20;   next: ({ items: newItems }) => {
&#x20;     items.value = newItems
&#x20;     isLoading.value = false
&#x20;   },
&#x20;   error: (err) => {
&#x20;     console.error('Subscription error:', err)
&#x20;     isLoading.value = false
&#x20;   }
&#x20; })
})

onBeforeUnmount(() => {
&#x20; // Prevent memory leaks by cleaning up the subscription
&#x20; if (subscription) {
&#x20;   subscription.unsubscribe()
&#x20; }
})
</script>

<template>
&#x20; <v-container>
&#x20;   <v-progress-linear v-if="isLoading" indeterminate color="primary" class="mb-4" />
&#x20;   
&#x20;   <v-row v-else>
&#x20;     <v-col v-for="item in items" :key="item.id" cols="12" sm="6" md="4">
&#x20;       <v-card class="mx-auto" variant="outlined">
&#x20;         <v-card-item>
&#x20;           <v-card-title>{{ item.content }}</v-card-title>
&#x20;         </v-card-item>
&#x20;       </v-card>
&#x20;     </v-col>
&#x20;   </v-row>
&#x20; </v-container>
</template>

```

---

## 4. Interaction and Output Guidelines (For Gemini Flash)

* Be Concise: Omit general explanations about how JavaScript or basic Vue works. Focus strictly on custom setup details for AWS Amplify Gen 2 or Vuetify 3.
* Targeted Changes: Do not reprint entire unchanged files. Provide clean code snippets showing only what to alter or insert.
* Error Handling: Wrap all server-side calls (Amplify Auth or Data client actions) in explicit try/catch blocks and expose helpful states to users via Vuetify alert components (v-alert).
