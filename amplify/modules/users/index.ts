import type {AmplifyModule} from '#modules/generic/AmplifyModule';
import {auth} from '../../auth/resource';
import {postAuthentication} from './functions/post-authentication/resource';
import {postConfirmation} from './functions/post-confirmation/resource';
import {preSignUp} from './functions/pre-signup/resource';
import {defineAuthChallenge} from './functions/define-auth-challenge/resource';
import {createAuthChallenge} from './functions/create-auth-challenge/resource';
import {verifyAuthChallengeResponse} from './functions/verify-auth-challenge-response/resource';
import {customMessage} from './functions/custom-message/resource';
import {cleanupUnfinishedSignups} from './functions/cleanup-unfinished-signups/resource';
import {setUserGroup} from './functions/set-user-group/resource';
import {setOwnGroup} from './functions/set-own-group/resource';
import {listGroupMembers} from './functions/list-group-members/resource';
import {checkAvailability} from './functions/check-availability/resource';
import {linkFederatedAccount} from './functions/link-federated-account/resource';
import {setInitialPassword} from './functions/set-initial-password/resource';
import {notifyPasswordChanged} from './functions/notify-password-changed/resource';
import {mfa} from './functions/mfa/resource';
import {invites} from './functions/invites/resource';
import {welcomeEmail} from './functions/welcome-email/resource';

/**
 * Every AmplifyModule of the users module: the Cognito user pool, its triggers, the account Lambdas and the signup
 * cleanup job. backend.ts imports this list (and nothing else from `users/`); a new function is added here.
 */
export const usersModules: AmplifyModule[] = [
    auth,
    postAuthentication,
    postConfirmation,
    preSignUp,
    defineAuthChallenge,
    createAuthChallenge,
    verifyAuthChallengeResponse,
    customMessage,
    cleanupUnfinishedSignups,
    setUserGroup,
    setOwnGroup,
    listGroupMembers,
    checkAvailability,
    linkFederatedAccount,
    setInitialPassword,
    notifyPasswordChanged,
    mfa,
    invites,
    welcomeEmail,
];
