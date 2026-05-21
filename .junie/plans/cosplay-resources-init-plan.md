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
    - Admin Panel: User management and content moderation/management.
    - User Activity: Track and display user last login timestamp.
- **Out of Scope**:
    - Direct messaging between users.
    - Marketplace/selling functionality.
    - Advanced Discord/Twitter integration (planned for future).

# Technical Design

### Current Implementation
The project is currently empty and will be built from scratch using modern AWS and Vue technologies.

### Key Decisions
- **AWS Amplify Gen 2**: Used for its TypeScript-first approach to backend definitions and seamless integration with Vue.
- **Vuetify 3**: Selected as the Material Design framework to provide a polished and responsive UI.
- **Cognito Admin Group**: A specific Cognito group (`Admin`) will be used to gate access to the administrative dashboard.
- **Data Modeling**: All content (resources, tips, comments) will be stored in Amazon DynamoDB via AWS AppSync (GraphQL), managed by Amplify Data.
- **Custom CDN with CloudFront**: A custom CDK stack will be used to provision a CloudFront distribution pointing to the S3 bucket, using the domain `cdn.cosplayresources.nl`.
- **SVG Avatars**: Default profile pictures will be generated as SVGs based on the user's selected pronouns during the signup wizard.
- **Login Tracking**: User's last login timestamp will be captured via a Cognito Post Authentication Lambda trigger and stored in the `Profile` model.

### Proposed Architecture
The application will follow a standard Single Page Application (SPA) architecture:
- **Frontend**: Vue 3 + Vuetify + Amplify UI Components.
- **Backend**: Managed by Amplify Gen 2 (Cognito, AppSync, DynamoDB, S3).
- **CDN**: CloudFront serving assets from S3 with custom domain integration.

### Storage & CDN (Custom CDK)
Amplify Gen 2 allows for custom CDK resources. We will:
1. Define standard storage using `defineStorage`.
2. Create a custom CDK stack in `amplify/backend.ts` to:
   - Create a CloudFront Distribution.
   - Configure it to use the S3 bucket as origin.
   - Attach the custom domain `cdn.cosplayresources.nl`.
   - Export the CDN URL to the frontend.

### Data Models (High Level)
```typescript
// amplify/data/resource.ts snippets
const schema = defineData({
  Profile: a.model({
    userId: a.string(),
    name: a.string(),
    pronouns: a.string(),
    bio: a.string(),
    socialLinks: a.json(), // Instagram, TikTok, etc.
    profilePic: a.string(),
    lastLogin: a.datetime(),
  }).authorization(allow => [
    allow.owner(),
    allow.authenticated().to(['read']),
    allow.group('Admin')
  ]),

  Category: a.model({
    name: a.string(),
    resources: a.hasMany('Resource', 'categoryId'),
  }).authorization(allow => [
    allow.authenticated().to(['read']),
    allow.group('Admin')
  ]),

  Resource: a.model({
    name: a.string(),
    url: a.string(),
    description: a.string(),
    categoryId: a.id(),
    category: a.belongsTo('Category', 'categoryId'),
    comments: a.hasMany('Comment', 'resourceId'),
    votes: a.hasMany('Vote', 'resourceId'),
  }).authorization(allow => [
    allow.authenticated(),
    allow.group('Admin')
  ]),

  Tip: a.model({
    title: a.string(),
    content: a.string(),
    // ... similar to Resource
  }),

  Comment: a.model({
    content: a.string(),
    resourceId: a.id(),
    // ...
  }),

  Vote: a.model({
    value: a.integer(), // 1 or -1
    resourceId: a.id(),
    // ...
  })
});
```

### Admin Panel Logic
- **Authorization**: Components or routes will check for the `Admin` group in the user's JWT.
- **User Management**: Will use the AWS SDK (via a Lambda function or Amplify's management API) to list and update Cognito users. The dashboard will display the `lastLogin` timestamp from the user's profile.
- **Protection**: Admins will be prevented from removing their own admin status through frontend validation and potentially a backend Lambda trigger to ensure system integrity.

# Testing

### Validation Approach
- **Auth Flow**: Verify social login, group-based redirection (admin vs user), and guest access limits.
- **Wizard**: Ensure the signup wizard triggers only for new profiles and correctly assigns the default picture.
- **CRUD Operations**: Test adding, editing, and deleting resources and categories as both a regular user and an admin.
- **Permissions**: Verify that regular users cannot access the admin panel or perform administrative actions (e.g., deleting other people's comments).

# Delivery Steps

### ✓ Step 1: Project Setup & Authentication
Initialize the project with Amplify Gen 2 and Vue 3 + Vuetify.
- Run `npm create amplify@latest` to set up the backend.
- Initialize a Vue 3 project with Vuetify 3.
- Configure Cognito in `amplify/auth/resource.ts` with basic social providers (Google/Facebook).
- Create a basic homepage and layout.

### ✓ Step 2: User Profiles, Storage & CDN
Implement the Profile data model, signup flow, and asset storage.
- Define the `Profile` model in `amplify/data/resource.ts`.
- Set up Amplify Storage (`defineStorage`) for profile pictures.
- Implement a custom CDK stack for CloudFront CDN with the domain `cdn.cosplayresources.nl`.
- Create a multi-step Wizard component for new users to set name and pronouns.
- Implement a Cognito Post Authentication trigger to update the `lastLogin` field in the `Profile` model.
- Implement logic to generate and assign a default SVG profile picture based on pronouns.
- Build the profile view and edit pages.

### ✓ Step 3: Resource Module (Websites/Stores) Implementation
Build the core resource database functionality.
- Define `Category`, `Resource`, `Comment`, and `Vote` models.
- Create views for browsing categories and viewing resource lists.
- Implement the "Add Resource" form for users.
- Add voting and commenting functionality to resource detail pages.

### ✓ Step 4: Tips & Tricks Module Implementation
Create the dedicated Tips & Tricks section.
- Define the `Tip` model (and any related sub-models for content).
- Implement the browsing and viewing interface for tips.
- Add submission and interaction (comments/votes) features if consistent with resources.

### ✓ Step 5: Admin Panel & Module Management
Build the administrative interface for user and content control.
- Implement middleware/guards to restrict access to the `Admin` Cognito group.
- Create the User Management dashboard (listing, role assignment, banning, viewing last login).
- Build the Content Management interface for managing categories and resource entries (edit/move/delete).