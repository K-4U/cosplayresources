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

Social login (Google, Microsoft/Outlook personal accounts; Facebook is scaffolded but
currently disabled/commented out) reads its Client IDs and Secrets via Amplify's own
`secret()` mechanism (see `amplify/auth/resource.ts`). These are managed per-branch in
the Amplify Console and per-sandbox locally — **not** shared automatically between them.

**Production (`main` branch):**

1. In the Amplify Console, navigate to **App Settings** > **Secrets**.
2. Add the following secrets:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `MICROSOFT_CLIENT_ID`
   - `MICROSOFT_CLIENT_SECRET`
   - (`FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` once Facebook is re-enabled)

**Local sandbox:**

```bash
npx ampx sandbox secret set GOOGLE_CLIENT_ID
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
npx ampx sandbox secret set MICROSOFT_CLIENT_ID
npx ampx sandbox secret set MICROSOFT_CLIENT_SECRET
```

(Each prompts for/reads the value; social login isn't required for local testing —
username/password sign-in works without these secrets being set.)

> Note: CDK's `SecretValue.ssmSecure()` (a shared-SSM-parameter approach) was evaluated
> as an alternative to avoid per-branch/sandbox duplication, but CloudFormation does not
> support SSM secure dynamic references on `AWS::Cognito::UserPoolIdentityProvider`
> properties — confirmed via a real deploy failure. Amplify's own `secret()` is the only
> working option for these fields.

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

### 7. Account Linking (Social Login → Existing Native Account)

When someone signs in with Google/Microsoft using the same (verified) email as an
existing native (username/password) account, sign-up alone no longer auto-links the
two — the user is prompted, right after their first federated login, to enter that
account's password to confirm the link (see `LinkAccountPrompt.vue` and
`amplify/functions/link-federated-account`). This requires:

- `ALLOW_ADMIN_USER_PASSWORD_AUTH` on the user pool client (added via CDK escape hatch
  in `amplify/auth/resource.ts`'s `postInit`), so the backend can verify the entered
  password with `AdminInitiateAuth` before calling `AdminLinkProviderForUser`.
- The `link-federated-account` Lambda's IAM role additionally has
  `cognito-idp:AdminInitiateAuth`, `cognito-idp:AdminLinkProviderForUser`, and
  `cognito-idp:AdminDeleteUser` (the last one to remove the temporary federated user if
  the prompt is cancelled or the password is entered incorrectly 3 times).

No additional deployment steps are needed beyond a normal `ampx sandbox`/branch deploy —
these permissions are provisioned automatically.

## Administrative Access

To access the Admin Panel:

1. Go to the Cognito User Pool created by Amplify.
2. Create a group named `Admin`.
3. Add your user to the `Admin` group.
4. Sign out and sign back in to the application to refresh your session tokens.
