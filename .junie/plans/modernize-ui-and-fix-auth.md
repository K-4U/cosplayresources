---
sessionId: session-260521-214918-6li1
---

# Requirements

### Overview & Goals
The objective is to overhaul the visual identity of "Cosplay Resources" to be more modern and professional, moving away from "stock" Material Design. Additionally, we need to resolve authentication configuration issues, ensure clear database table naming, automatically populate default categories, and introduce internationalization (i18n) support. Finally, we'll refine the first-time user experience with a welcoming signup wizard.

### Scope
- **In Scope**:
    - Fix Amplify configuration to enable Cognito authentication.
    - **Clear DynamoDB Table Names**: Rename tables to "Categories", "Comments", "Resources", etc., removing default hashes.
    - **Automatic Database Seeding**: Detect empty categories and seed defaults (Wigs, Lenses, Foam, Filament) on app load.
    - **Internationalization (i18n)**: Set up `vue-i18n` with an English locale file to manage all UI strings.
    - **Refined Signup Wizard**: Ensure it only runs once per user and add a "fun/welcoming" intro.
    - Integrate Tailwind CSS for advanced styling.
    - Complete UI redesign (Theme, Home page, Navigation).
    - **Dark mode auto-switch** based on system preferences.
    - **Glassmorphism-inspired theme** (glass-like effects).
- **Out of Scope**:
    - Adding new functional modules (e.g., messaging).
    - Mobile app development.

# Technical Design

### Current Implementation
- **Authentication**: Cognito is defined in the backend but `Amplify.configure` is commented out in `main.ts`, leading to "no userpool" errors.
- **UI**: Uses default Vuetify 3 "purple" theme which looks dated and generic.
- **Styling**: Limited to Vuetify components and basic CSS.

### Key Decisions
- **Tailwind CSS Integration**: Use Tailwind alongside Vuetify to leverage the best of both: Vuetify for complex components (dialogs, tables) and Tailwind for spacing, layout, and modern custom designs.
- **Custom Table Names**: Use CDK L1 overrides in `amplify/backend.ts` to set physical names for DynamoDB tables (e.g., `tableName: 'Categories'`), ensuring visibility and clarity in the AWS Console.
- **Silent Auto-Seeding**: Instead of a manual UI button, implement a utility that runs during application initialization. It will check if any categories exist and, if not, automatically create the default set (Wigs, Lenses, Foam, Filament).
- **Internationalization (i18n)**: Implement `vue-i18n` as the single source of truth for text. All hardcoded strings will move to `src/locales/en.json`.
- **First-Time User Experience**: Maintain the `needsProfile` check (checking for a `Profile` record tied to Cognito `sub`). If missing, trigger a "celebratory" version of the Signup Wizard.
- **Custom Theme**: Implement a "Midnight/Teal" professional theme instead of the default purple.
- **Dark Mode Auto-Switch**: Configure Vuetify to automatically switch between light and dark themes based on the user's system settings.
- **Glassmorphism**: Apply glassmorphism effects (translucency, backdrop-blur) to the app bar, navigation drawer, and cards for a premium, modern feel.

### Proposed Changes
- **Backend Connection & Infrastructure**:
    - Uncomment Amplify setup in `main.ts`.
    - Update `amplify/backend.ts` with CDK overrides to rename DynamoDB tables.
- **Styling & Framework Layer**:
    - Install Tailwind CSS and integrate with Vite.
    - Install and configure `vue-i18n` with initial `en.json`.
    - Update `vuetify.ts` with custom `light` and `dark` theme definitions.
    - Implement a theme-watcher in `App.vue` or `vuetify.ts` to sync with `prefers-color-scheme`.
- **Components**:
    - **App.vue**: Redesign the shell with a glass app bar and navigation drawer.
    - **index.vue**: Create a landing page with a hero section, gradients, and feature cards using glass effects.
    - **SignupWizard.vue**: Add a "Happy to have you!" greeting step and use translated strings.
- **Utilities**:
    - Create `src/utils/seed.ts` and call it from `src/App.vue`.
    - Create `src/plugins/i18n.ts` for plugin initialization.

### File Structure
- `src/plugins/vuetify.ts`: Custom theme definitions.
- `tailwind.config.js`: Tailwind configuration.
- `src/utils/seed.ts`: (New) Seeding logic for categories.
- `src/style.css`: Updated with Tailwind directives and brand variables.

# Testing

### Validation Approach
- **Auth Check**: Verify that the Login/Signup page loads without "no userpool" errors.
- **i18n Check**: Verify that text is loaded from the JSON file and can be easily swapped for other languages.
- **Signup Flow**: Verify that the "Happy to have you" message appears only for new accounts and is skipped for returning users with profiles.
- **Table Name Audit**: Check the AWS DynamoDB console to ensure tables are named "Categories", "Resources", etc.
- **Auto-Seed Check**: Wipe categories in the DB, reload the app, and verify that "Wigs, Lenses, Foam, Filament" are recreated.
- **Visual Audit**: Compare the new UI against the "modern, glass-like, not purple" requirement.
- **Dark Mode Check**: Verify the theme switches automatically when system preference changes.
- **Tailwind Check**: Verify that Tailwind utility classes work correctly in Vue templates.

# Delivery Steps

### ✓ Step 1: Fix Backend Connection & Authentication
Uncomment Amplify configuration in `src/main.ts` and ensure `amplify_outputs.json` is correctly imported. This is critical for authentication to work.
- Uncomment `Amplify.configure(outputs)` in `src/main.ts`.
- Ensure `amplify_outputs.json` is imported correctly.

### ✓ Step 2: Customize DynamoDB Table Names
Implement clear naming for DynamoDB tables to remove auto-generated hashes and improve console readability.
- Modify `amplify/backend.ts` to access `backend.data.resources.cfnResources.amplifyDynamoDbTables`.
- Set the `tableName` property for `Category`, `Comment`, `Resource`, `Tip`, `Profile`, and `Vote` models to their respective names without hashes.

### ✓ Step 3: Integrate Tailwind CSS & i18n Support
Install and configure Tailwind CSS and `vue-i18n` to provide utility-based styling and internationalization.
- Install `tailwindcss`, `postcss`, `autoprefixer`, and `vue-i18n`.
- Create `src/locales/en.json` and initialize `src/plugins/i18n.ts`.
- Update `vite.config.ts` and `src/main.ts` to support both plugins.

### ✓ Step 4: Modernize UI Theme & Glassmorphism
Customize the Vuetify theme to implement a modern professional palette with automatic dark mode and glass effects.
- Define custom `light` and `dark` themes in `src/plugins/vuetify.ts`.
- Implement a theme-switching utility to detect system `prefers-color-scheme`.
- Set global glassmorphism styles (backdrop-blur, semi-transparent backgrounds) in `src/style.css`.

### ✓ Step 5: Implement Automatic Category Seeding
Ensure the requested categories (Wigs, Lenses, Foam, Filament) are automatically added to the database when empty.
- Create `src/utils/seed.ts` with logic to list categories and create defaults if the list is empty.
- Integrate the seeder into `src/App.vue` to run on application initialization.

### ✓ Step 6: Redesign Layout, Landing Page & Signup Wizard
Redesign the core UI components for a high-quality, welcoming, and modern user experience.
- Implement a Hero section in `src/views/index.vue` with gradients and clear call-to-actions.
- Update `src/App.vue` shell with glass app bar and navigation.
- Update `SignupWizard.vue` with a "Happy to have you!" greeting step and ensure it only triggers when a profile is missing.
- Use i18n translation keys for all redesigned text.