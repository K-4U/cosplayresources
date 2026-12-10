import {type defineAuth, secret} from '@aws-amplify/backend';
import {Stack} from 'aws-cdk-lib';
import {CfnUserPoolDomain} from 'aws-cdk-lib/aws-cognito';
import {allGroups} from './groups';
import {postAuthentication} from '../functions/post-authentication/resource';
import {postConfirmation} from '../functions/post-confirmation/resource';
import {preSignUp} from '../functions/pre-signup/resource';
import {defineAuthChallenge} from '../functions/define-auth-challenge/resource';
import {createAuthChallenge} from '../functions/create-auth-challenge/resource';
import {verifyAuthChallengeResponse} from '../functions/verify-auth-challenge-response/resource';
import {customMessage} from '../functions/custom-message/resource';
import {AUTH_CUSTOM_DOMAIN, OAUTH_CALLBACK_URLS, OAUTH_LOGOUT_URLS} from '#shared/config';

export {allGroups};

/**
 * The user pool's configuration. Amplify only accepts the `defineAuth(...)` CALL in `amplify/auth/resource.ts`
 * (import-path check), so that file stays a thin wrapper: it passes this object to `defineAuth` and `authPostInit`
 * to the module. Everything about the pool itself lives here.
 */
export const authProps: Parameters<typeof defineAuth>[0] = {
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        // CDK's UserPoolIdentityProviderGoogle defaults to scopes: ['profile'] only,
        // which excludes 'email' -- our user pool requires the email attribute, so
        // without this Cognito rejects the OAuth request with
        // "attributes required: [email]" before ever redirecting to Google.
        scopes: ['openid', 'profile', 'email'],
        // Maps Google's profile picture into Cognito's standard `picture` attribute,
        // consumed by the mini post-signup wizard (useCompleteProfileFlow.ts) to
        // pre-fill/import the user's avatar.
        //
        // Also maps Google's email_verified claim -- without this, Cognito defaults
        // federated users' email_verified to false, which would block the account-linking
        // eligibility check in functions/link-federated-account/handler.ts (only offers to
        // link when email_verified is true, as a safety gate against spoofed emails).
        attributeMapping: {
          profilePicture: 'picture',
          emailVerified: 'email_verified',
        },
      },
      // Discord has no built-in Cognito provider, but it publishes OIDC discovery at
      // https://discord.com/.well-known/openid-configuration, so it is wired as a custom OIDC IdP.
      // The IdP name ('Discord') becomes the federated username prefix (`Discord_<sub>`) and the
      // ProviderName for AdminLinkProviderForUser -- it must equal the registry entry's
      // `cognitoName` in amplify/modules/users/auth/auth-providers.ts.
      oidc: [
        {
          name: 'Discord',
          clientId: secret('DISCORD_CLIENT_ID'),
          clientSecret: secret('DISCORD_CLIENT_SECRET'),
          issuerUrl: 'https://discord.com',
          // `openid` -> id_token/userinfo, `identify` -> profile claims, `email` -> email claim.
          scopes: ['openid', 'identify', 'email'],
          // Discord's userinfo may omit email_verified; Cognito then marks the email unverified,
          // so link-federated-account's verified-email gate simply won't offer account linking.
          attributeMapping: {
            email: 'email',
            emailVerified: 'email_verified',
            profilePicture: 'picture',
          },
        },
      ],
      /*facebook: {
        clientId: secret('FACEBOOK_CLIENT_ID'),
        clientSecret: secret('FACEBOOK_CLIENT_SECRET'),
      },*/
      logoutUrls: OAUTH_LOGOUT_URLS,
      callbackUrls: OAUTH_CALLBACK_URLS,
    },
  },
  // TOTP only (SMS costs money). OPTIONAL because Cognito cannot require MFA per group: the staff rule in
  // `auth/mfa.ts` is enforced by `set-user-group`, `post-authentication` and the `mfa` Lambda.
  multifactor: {
    mode: 'OPTIONAL',
    totp: true,
    sms: false,
  },
  userAttributes: {
    locale: {
      required: false,
      mutable: true,
    },
    nickname: {
      required: false,
      mutable: true,
    },
    'custom:pronouns': {
      dataType: 'String',
      mutable: true,
    },
    'custom:lastSeen': {
      dataType: 'String',
      mutable: true,
    },
    'custom:passwordSetAt': {
      dataType: 'String',
      mutable: true,
    },
    // One-time passwordless re-auth token, written by link-federated-account/handler.ts right
    // after it links a federated identity to an existing native account, and consumed exactly
    // once by verify-auth-challenge-response/handler.ts to silently sign the frontend into
    // that existing account -- see define-auth-challenge/create-auth-challenge/
    // verify-auth-challenge-response for the full CUSTOM_AUTH flow this powers.
    'custom:linkToken': {
      dataType: 'String',
      mutable: true,
    },
    'custom:linkTokenExp': {
      dataType: 'String',
      mutable: true,
    },
  },
  groups: [...allGroups],
  triggers: {
    postAuthentication: postAuthentication.resource,
    postConfirmation: postConfirmation.resource,
    preSignUp: preSignUp.resource,
    defineAuthChallenge: defineAuthChallenge.resource,
    createAuthChallenge: createAuthChallenge.resource,
    verifyAuthChallengeResponse: verifyAuthChallengeResponse.resource,
    customMessage: customMessage.resource,
  },
};

/** CDK escape hatches on the pool, run after `defineBackend()`. `backend` is the object `backend.ts` builds. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function authPostInit(backend: any): void {
  const {cfnUserPool, cfnUserPoolClient} = backend.auth.resources.cfnResources;

  // Allow sign-in with either username OR email.
  // Amplify Gen 2's defineAuth does not support this directly — requires CDK escape hatch.
  // usernameAttributes=[] means the Cognito native username is the primary ID.
  // aliasAttributes=['email'] makes email a valid secondary sign-in identifier.
  cfnUserPool.usernameAttributes = [];
  cfnUserPool.aliasAttributes = ['email'];

  cfnUserPoolClient.accessTokenValidity = 15;
  cfnUserPoolClient.idTokenValidity = 15;
  cfnUserPoolClient.refreshTokenValidity = 7;
  cfnUserPoolClient.tokenValidityUnits = {
    accessToken: 'minutes',
    idToken: 'minutes',
    refreshToken: 'days',
  };

  // Amplify's defineAuth only enables ALLOW_USER_AUTH by default. The link-federated-account
  // Lambda needs AdminInitiateAuth (ADMIN_USER_PASSWORD_AUTH) to verify a user's password
  // before linking their federated identity to that native account.
  cfnUserPoolClient.explicitAuthFlows = [
    ...(cfnUserPoolClient.explicitAuthFlows ?? []),
    'ALLOW_ADMIN_USER_PASSWORD_AUTH',
    // Needed for the silent passwordless re-auth performed right after linking a federated
    // identity to an existing native account (see the define/create/verifyAuthChallenge
    // triggers wired above) -- CUSTOM_WITHOUT_SRP is the client-side flow name Amplify's
    // signIn() uses to drive this.
    'ALLOW_CUSTOM_AUTH',
  ];

  // Use SES for transactional emails (verification codes, password reset, etc.)
  const accountId = Stack.of(backend.auth.resources.userPool).account;
  cfnUserPool.emailConfiguration = {
    emailSendingAccount: 'DEVELOPER',
    sourceArn: `arn:aws:ses:eu-central-1:${accountId}:identity/no-reply@cosplayresources.nl`,
    from: 'CosplayResources.nl <no-reply@cosplayresources.nl>',
  };

  if (process.env.AWS_BRANCH === 'main') {
    const certificateArn = process.env.CUSTOM_DOMAINS_CERT_ARN;
    if (!certificateArn) {
      throw new Error('CUSTOM_DOMAINS_CERT_ARN env var not set (required on main for Cognito custom domain)');
    }
    if (!certificateArn.startsWith('arn:aws:acm:us-east-1:')) {
      throw new Error('CUSTOM_DOMAINS_CERT_ARN must be an ACM certificate ARN in us-east-1 for Cognito custom domain');
    }

    new CfnUserPoolDomain(backend.auth.resources.userPool, 'MainCustomDomain', {
      domain: AUTH_CUSTOM_DOMAIN,
      userPoolId: cfnUserPool.ref,
      customDomainConfig: {
        certificateArn,
      },
      managedLoginVersion: 2,
    });
  }
}
