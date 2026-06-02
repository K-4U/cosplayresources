import {defineAuth} from '@aws-amplify/backend';
import {Stack} from 'aws-cdk-lib';
import {StringParameter} from 'aws-cdk-lib/aws-ssm';
import {defineModule} from '../AmplifyModule';
import {allGroups, allNonAdminGroups, allReadOnlyGroups} from './groups';
import {postAuthentication} from './post-authentication/resource';
import {postConfirmation} from './post-confirmation/resource';
import {preSignUp} from './pre-signup/resource';
import {preTokenGeneration} from './pre-token-generation/resource';

export {allGroups, allNonAdminGroups, allReadOnlyGroups};

export const auth = defineModule({
  name: 'auth',
  resource: defineAuth({
    loginWith: {
      email: true,
      externalProviders: {
        /*google: {
          clientId: secret('GOOGLE_CLIENT_ID'),
          clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        },
        facebook: {
          clientId: secret('FACEBOOK_CLIENT_ID'),
          clientSecret: secret('FACEBOOK_CLIENT_SECRET'),
        },*/
        logoutUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
        callbackUrls: ['http://localhost:5173/', 'https://main.d123456789.amplifyapp.com/'],
      },
    },
    userAttributes: {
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
    },
    groups: allGroups,
    triggers: {
      postAuthentication: postAuthentication.resource,
      postConfirmation: postConfirmation.resource,
      preSignUp: preSignUp.resource,
      preTokenGeneration: preTokenGeneration.resource,
    },
  }),

  postInit(backend) {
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

    /*// Use SES for transactional emails (verification codes, password reset, etc.)
    const accountId = Stack.of(backend.auth.resources.userPool).account;
    cfnUserPool.emailConfiguration = {
      emailSendingAccount: 'DEVELOPER',
      sourceArn: `arn:aws:ses:eu-central-1:${accountId}:identity/no-reply@cosplayresources.nl`,
      from: 'Koen van CosplayResources.nl <no-reply@cosplayresources.nl>',
    };*/

    new StringParameter(Stack.of(backend.auth.resources.userPool), 'UserPoolIdSsmParam', {
      parameterName: '/cosplay/auth/userPoolId',
      stringValue: backend.auth.resources.userPool.userPoolId,
    });
  },
});

