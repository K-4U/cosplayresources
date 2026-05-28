s# Developer Agent Rules & System Prompt (agents.md)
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
  <authenticator>
    <template v-slot="{ user, signOut }">
      <v-card class="pa-4 text-center mx-auto" max-width="400">
        <v-card-title>Welcome, {{ user?.username }}!</v-card-title>
        <v-card-actions>
          <v-btn block color="error" variant="elevated" @click="signOut">
            Sign Out
          </v-btn>
        </v-card-actions>
      </v-card>
    </template>
  </authenticator>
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
  // Establish a real-time reactive subscription to the model
  subscription = client.models.Todo.observeQuery().subscribe({
    next: ({ items: newItems }) => {
      items.value = newItems
      isLoading.value = false
    },
    error: (err) => {
      console.error('Subscription error:', err)
      isLoading.value = false
    }
  })
})

onBeforeUnmount(() => {
  // Prevent memory leaks by cleaning up the subscription
  if (subscription) {
    subscription.unsubscribe()
  }
})
</script>

<template>
  <v-container>
    <v-progress-linear v-if="isLoading" indeterminate color="primary" class="mb-4" />
    
    <v-row v-else>
      <v-col v-for="item in items" :key="item.id" cols="12" sm="6" md="4">
        <v-card class="mx-auto" variant="outlined">
          <v-card-item>
            <v-card-title>{{ item.content }}</v-card-title>
          </v-card-item>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

```

---

## 4. Interaction and Output Guidelines (For Gemini Flash)

* Be Concise: Omit general explanations about how JavaScript or basic Vue works. Focus strictly on custom setup details for AWS Amplify Gen 2 or Vuetify 3.
* Targeted Changes: Do not reprint entire unchanged files. Provide clean code snippets showing only what to alter or insert.
* Error Handling: Wrap all server-side calls (Amplify Auth or Data client actions) in explicit try/catch blocks and expose helpful states to users via Vuetify alert components (v-alert).

## 5. General Code Standards
* TypeScript Strictness: Always use explicit types for props, data, and function returns. Avoid any implicit "any" types.
* Component Modularity: Break down complex UI into smaller, reusable components. Each component should have a single responsibility.
* Accessibility: Ensure all interactive elements are keyboard accessible and include appropriate ARIA attributes where necessary.
* Performance: Use lazy loading for components and optimize data fetching strategies to minimize unnecessary re-renders and API calls.
* Divide modules logically: Keep authentication, data management, and UI components in separate folders for better maintainability and clarity.
* This also applies to what is defined as a module, e.g. Tips & Tricks, Profiles, Project management, Resources, and any future additions to the application

## 6. Component Self-Extraction Rule

**Components accept raw entities and compute what they need internally. Parents pass entities, not pre-derived data.**

```ts
// ✅ Correct — parent passes the raw entity
<ProfileSocialLinks
:
profile = "profile" / >

    // ❌ Wrong — parent prepares data the child should derive itself
    <ProfileSocialLinks
:
external - links = "externalSocialLinks"
:
text - links = "textSocialLinks" / >
```

- A component that needs `profile.socialLinks` formatted into icon-link arrays does that formatting **inside the
  component**, not in the parent.
- Props should be the minimum raw inputs needed (e.g., the entity, a route param, a boolean flag from auth context).
- Derived/computed values (formatted strings, filtered arrays, mapped objects) **always live in the component that
  displays them**.
- When refactoring: if a parent is computing something only to pass it straight to one child, move that computation into
  the child.