# Deployment Guide: Cosplay Resources (Amplify Gen 2)

This project uses AWS Amplify Gen 2, which provides a code-first experience for building full-stack applications.

## Prerequisites

- An AWS Account.
- Node.js (v18.x or later).
- AWS CLI configured with appropriate permissions (for local sandbox).

## Local Development (Sandbox)

To start a local development environment with a cloud-backed sandbox:

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the Amplify sandbox:
   ```bash
   npx amplify sandbox
   ```
   *This will deploy your backend resources (Auth, Data, Storage) to a temporary sandbox environment.*

3. In a separate terminal, start the Vite dev server:
   ```bash
   npm run dev
   ```

## Production Deployment

### 1. Connect to AWS Amplify Console

1. Push your code to a Git provider (GitHub, GitLab, Bitbucket).
2. Go to the [AWS Amplify Console](https://console.aws.amazon.com/amplify/home).
3. Click **"Create new app"** and select your Git provider.
4. Choose the repository and the branch (e.g., `main`).

### 2. Configure Build Settings

Amplify Gen 2 automatically detects the build settings for Vue and Vite. Ensure the following:

- **Build command**: `npm run build`
- **Output directory**: `dist`

### 3. Set Secrets (Social Auth)

If you are using Google or Facebook login, you must provide the Client IDs and Secrets as **Secrets** in the Amplify Console:

1. In the Amplify Console, navigate to **App Settings** > **Secrets**.
2. Add the following secrets:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `FACEBOOK_CLIENT_ID`
   - `FACEBOOK_CLIENT_SECRET`

### 4. Update Auth Callbacks

In `amplify/auth/resource.ts`, update the `logoutUrls` and `callbackUrls` to match your actual Amplify production URL:

```typescript
      logoutUrls: ['http://localhost:5173/', 'https://main.YOUR_APP_ID.amplifyapp.com/'],
      callbackUrls: ['http://localhost:5173/', 'https://main.YOUR_APP_ID.amplifyapp.com/'],
```

### 5. Custom Domain & CDN

The project includes a custom CDK stack for CloudFront (`amplify/custom/cdn.ts`). 
To fully activate `cdn.cosplayresources.nl`:

1. Ensure the domain `cosplayresources.nl` is managed in Route 53.
2. Update the `CustomCdn` construct in `amplify/custom/cdn.ts` with your SSL Certificate ARN if you have one.
3. The CloudFront distribution will be created automatically during deployment.

### 6. Post-Authentication Lambda

The system automatically tracks the `lastLogin` timestamp using a Post-Authentication Lambda trigger. No manual configuration is required as it is defined in `amplify/auth/resource.ts`.

## Administrative Access

To access the Admin Panel:

1. Go to the Cognito User Pool created by Amplify.
2. Create a group named `Admin`.
3. Add your user to the `Admin` group.
4. Sign out and sign back in to the application to refresh your session tokens.
