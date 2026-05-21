---
sessionId: session-260520-214857-6ful
---

# Requirements

### Overview & Goals
The "Cosplay Resources" project aims to provide a centralized hub for cosplayers to find tools, materials, and advice. The initial focus is on a community-driven database of websites (stores) and a dedicated section for tips and tricks.

### Scope
- **In Scope**:
    - User Authentication via AWS Cognito (Social logins).
    - User Profiles with social media links, a signup wizard, and SVG-based default avatars.
    - Resource Module: Categorized websites with descriptions, voting, and comments.
    - Storage & CDN: S3-backed storage for user assets with a CloudFront CDN and custom domain (`cdn.cosplayresources.nl`).
    - Tips & Tricks Module: A separate section for guides and advice.
    - Admin Panel: Multi-view administrative module for user management and content moderation.
    - User Activity: Track and display user last login timestamp.
    - **Auto-discovered (file-based) routing**: Using `unplugin-vue-router`.
    - **Modular Folder Structure**: Organization of code by feature/module (Resources, Tips, Admin, etc.) as per General Code Standards.
- **Out of Scope**:
    - Direct messaging between users.
    - Marketplace/selling functionality.
    - Advanced Discord/Twitter integration (planned for future).

# Technical Design

### Current Implementation
The project has a basic setup with Amplify Gen 2 and Vue 3 + Vuetify. However, routing is manual, the admin panel is a single page, and security checks for the admin panel are incomplete.

### Key Decisions
- **File-based Routing**: Use `unplugin-vue-router` to automatically generate routes from the `src/views` directory structure.
- **Modular Architecture**: Implement the "General Code Standards" by organizing the codebase into logical modules. Each module (e.g., Resources, Tips, Admin) will have its own directory containing its specific components, composables, and logic.
- **Admin Module Structure**: Reorganize the Admin panel into a dedicated view folder (`src/views/admin/`) with sub-pages (`index.vue`, `users.vue`, `content.vue`).
- **Route Protection**: Implement a global navigation guard to check for the `Admin` Cognito group before entering any `/admin` route.
- **Improved SVG Avatars**: Use Material Design Icons (`@mdi/font`) or a more sophisticated SVG generation strategy for pronoun-based avatars, ensuring they are visually distinct and polished.
- **Deployment Documentation**: Provide a comprehensive `DEPLOYMENT.md` for Amplify Gen 2.

### Proposed Architecture
The application will transition to a more modular and automated structure:
- **Routing**: `unplugin-vue-router` will handle route discovery.
- **Module Structure**:
  ```
  src/
    modules/
      {module_name}/
        components/
        composables/
    views/
      admin/
        index.vue
        users.vue
        content.vue
      resources/
        index.vue
        [id].vue
      tips/
        index.vue
        [id].vue
  ```
- **Security**: `App.vue` and the router guard will dynamically show/hide and protect admin navigation based on the user's groups.

### Admin Panel Logic
- **Authorization**: A global `beforeEach` guard in the router will verify `Admin` group membership for any route starting with `/admin`.
- **User Management**: Enhanced dashboard listing users with their roles, `lastLogin`, and administrative actions.

# Testing

### Validation Approach
- **Routing**: Verify that navigating to `/resources/123` correctly loads the detail view.
- **Security**: Attempt to access `/admin` as a non-admin user and verify redirection or error message.
- **Auth Flow**: Confirm the Signup Wizard triggers for new users and correctly saves the SVG avatar to S3.
- **Deployment**: Follow the README instructions to verify the deployment process.

# Delivery Steps

### ✓ Step 1: Project Setup & Authentication
Initialize the project with Amplify Gen 2 and Vue 3 + Vuetify.

### ✓ Step 2: User Profiles, Storage & CDN
Implement the Profile data model, signup flow, and asset storage.

### ✓ Step 3: Resource Module (Websites/Stores) Implementation
Build the core resource database functionality.

### ✓ Step 4: Tips & Tricks Module Implementation
Create the dedicated Tips & Tricks section.

### ✓ Step 5: Admin Panel & Module Management
Build the administrative interface for user and content control.

### ✓ Step 6: Routing Refactor & Auto-Discovery
Implement file-based routing and reorganize views.
- Install and configure `unplugin-vue-router`.
- Update `vite.config.ts`, `main.ts`, and `tsconfig.json` to support auto-routing.
- Move existing views into the new folder structure (e.g., `src/views/resources/index.vue`).
- Rename files to match `unplugin-vue-router` conventions (e.g., `[id].vue` for dynamic parameters).

### ✓ Step 7: Modularization & Admin Revamp
Restructure the project into logical modules and enhance the Admin panel.
- Create `src/modules/` directory and move components/logic from `src/components` and `src/views` into module-specific folders (e.g., `src/modules/resources`).
- Split `AdminView.vue` into multiple views under `src/views/admin/`.
- Implement a robust Vue Router navigation guard to protect `/admin` routes.
- Update `App.vue` to show/hide Admin navigation links based on user group membership.
- Improve the SVG generator in `SignupWizard.vue` to use Material Design Icons or more sophisticated designs.

### ✓ Step 8: Deployment Documentation & Final Polish
Finalize the project with clear instructions and minor improvements.
- Create `DEPLOYMENT.md` with step-by-step instructions for AWS Amplify Gen 2 deployment.
- Ensure the Signup Wizard flow is robust and triggers correctly on first sign-in.
- Final review of "General Code Standards" compliance across all modules.

### ✓ Step 9: Guest Access & Creation Restrictions
Enable guest browsing while restricting content creation to authenticated users.
- Update `amplify/data/resource.ts` to allow guest read access for Resources, Tips, Comments, and Votes.
- Refactor `App.vue` to allow guest access to the main shell.
- Implement a dedicated `/login` page and update router guards for `/resources/add`, `/tips/add`, `/profile`, and `/admin`.
- Ensure "Add" buttons are only visible or functional for signed-in users.

###   * Step 10: Fix Backend Deployment & Last Login Tracking

Address bundling errors and ensure last login tracking is fully functional.

- Fix `esbuild` resolution errors in Lambda handlers by using standard environment access.
- Verify that the `postAuthentication` trigger is correctly registered in `auth/resource.ts`.
- Ensure proper IAM permissions for the Lambda function to access the Profile table.