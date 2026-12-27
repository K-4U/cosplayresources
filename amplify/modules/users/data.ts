import {a} from '@aws-amplify/backend';
import {checkAvailability} from './functions/check-availability/resource';
import {linkFederatedAccount} from './functions/link-federated-account/resource';
import {notifyPasswordChanged} from './functions/notify-password-changed/resource';
import {mfa} from './functions/mfa/resource';
import {invites} from './functions/invites/resource';
import {setInitialPassword} from './functions/set-initial-password/resource';
import {setUserGroup} from './functions/set-user-group/resource';
import {setOwnGroup} from './functions/set-own-group/resource';
import {listGroupMembers} from './functions/list-group-members/resource';
import {auditStampField} from '#modules/audit/stampField';

/**
 * Data fragment of the users module: Profiles, per-user module settings, the audit log and everything account related (sign-in linking, groups, passwords).
 * Plain object, spread into the one `a.schema({...})` in `amplify/data/resource.ts` (relationships and `a.ref` use model
 * names, so every fragment has to be in that one schema). Models first, then custom types, then queries and mutations.
 */
export const usersData = {
  Profile: a.model({
    userId: a.string().required().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.owner().identityClaim('sub'),
      allow.group('Admin'),
    ]),
    username: a.string(),
    nickname: a.string(),
    pronouns: a.string(),
    bio: a.string(),
    socialLinks: a.json(),
    profilePic: a.string(),
    ...auditStampField(),
    owner: a.string(),
    // Mirror of the user's badge/pill-worthy Cognito groups (`isPublicGroup` in `auth/groups.ts`), kept in sync by
    // `setUserGroup` / `setOwnGroup` (`syncPublicGroups`). Read-only for every client: badges and pills read this
    // instead of calling the (now Admin-only) `listGroupMembers` query.
    publicGroups: a.string().array().authorization(allow => [
      allow.publicApiKey().to(['read']),
      allow.authenticated().to(['read']),
      allow.owner().identityClaim('sub').to(['read']),
      allow.group('Admin').to(['read']),
    ]),
  }).identifier(['userId']).secondaryIndexes(index => [
    index('username').name('profilesByUsername'),
  ]).authorization(allow => [
    allow.publicApiKey().to(['read']),
    // Signed-in readers see what a guest sees (the gateway sends signed-in calls as userPool).
    allow.authenticated().to(['read']),
    allow.owner().identityClaim('sub'),
    allow.group('Admin'),
  ]),

  // Per-user preferences, one row per (user, module). `moduleKey` is the AppModule `key`; `values` is that
  // module's settings object (JSON), merged over the module's typed defaults on the client.
  // Owner-only on purpose: no Admin group rule, because an Admin-group list() would return every user's rows.
  ModuleSettings: a.model({
    userId: a.string().required(),
    moduleKey: a.string().required(),
    values: a.json(),
    owner: a.string(),
  }).identifier(['userId', 'moduleKey']).authorization(allow => [
    allow.owner().identityClaim('sub'),
  ]),

  AuditLog: a.model({
    actorId: a.string().required(),
    actorName: a.string(),
    entityType: a.string().required(),
    entityId: a.string().required(),
    entityLabel: a.string(),
    // Route (with #comment-<id>) of where a deleted comment lived; only set by softDeleteComment.
    entityPath: a.string(),
    // Author of the entity the action was done to, when that isn't the actor (a moderator removing a comment).
    // Written by the Lambda from the stored row, never taken from the client.
    targetUserId: a.string(),
    // Optional moderator note on why someone else's comment was removed.
    reason: a.string(),
    action: a.string().required(),
    field: a.string(),
    oldValue: a.string(),
    newValue: a.string(),
  }).secondaryIndexes(index => [
    index('entityType'),
    index('actorId'),
    index('entityId'),
    index('targetUserId'),
  ]).authorization(allow => [
    // Read-only for everyone: rows are written by Lambdas only (audit-stream, and the transactional ones), never by a client.
    allow.group('Admin').to(['read']),
    allow.group('Moderator').to(['read']),
  ]),

  // An invite code of the closed beta as an Admin sees it (table and rules: `invites/invite-store.ts`).
  Invite: a.customType({
    code: a.string().required(),
    status: a.string().required(),
    note: a.string(),
    createdAt: a.string().required(),
    username: a.string(),
    usedAt: a.string(),
  }),

  // Closed beta. `checkInvite` is asked before an account exists and answers only valid, unknown, used or revoked.
  checkInvite: a.query()
      .arguments({code: a.string().required()})
      .returns(a.string().required())
      .handler(a.handler.function(invites.getResource()))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),

  listInvites: a.query()
      .returns(a.ref('Invite').array())
      .handler(a.handler.function(invites.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  createInvite: a.mutation()
      .arguments({note: a.string()})
      .returns(a.ref('Invite'))
      .handler(a.handler.function(invites.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  // False when the code was already used (or never existed).
  revokeInvite: a.mutation()
      .arguments({code: a.string().required()})
      .returns(a.boolean())
      .handler(a.handler.function(invites.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  checkAvailability: a.query()
      .arguments({username: a.string(), email: a.string()})
      .returns(a.customType({
        usernameAvailable: a.boolean().required(),
        emailAvailable: a.boolean().required(),
      }))
      .handler(a.handler.function(checkAvailability.getResource()))
      .authorization(allow => [allow.publicApiKey(), allow.authenticated()]),

  setUserGroup: a.mutation()
      .arguments({userId: a.string().required(), groupName: a.string().required(), inGroup: a.boolean().required()})
      .returns(a.boolean())
      .handler(a.handler.function(setUserGroup.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  setOwnGroup: a.mutation()
      .arguments({groupName: a.string().required(), inGroup: a.boolean().required()})
      .returns(a.boolean())
      .handler(a.handler.function(setOwnGroup.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Admin tooling only: badges/pills read `Profile.publicGroups` instead (see `syncPublicGroups`).
  listGroupMembers: a.query()
      .arguments({groupName: a.string().required()})
      .returns(a.string().array())
      .handler(a.handler.function(listGroupMembers.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  findLinkCandidate: a.query()
      .returns(a.customType({
        found: a.boolean().required(),
        maskedUsername: a.string(),
        hasPassword: a.boolean(),
        linkedProviders: a.string().array(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  linkFederatedAccount: a.mutation()
      .arguments({password: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  setInitialPassword: a.mutation()
      .arguments({newPassword: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
      }))
      .handler(a.handler.function(setInitialPassword.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Turning TOTP off is server-side so the staff rule, the audit row and the owner's email cannot be skipped (`mfa` Lambda).
  disableOwnMfa: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        revokedGroups: a.string().array(),
      }))
      .handler(a.handler.function(mfa.getResource()))
      .authorization(allow => [allow.authenticated()]),

  resetUserMfa: a.mutation()
      .arguments({userId: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        revokedGroups: a.string().array(),
      }))
      .handler(a.handler.function(mfa.getResource()))
      .authorization(allow => [allow.group('Admin')]),

  notifyPasswordChanged: a.mutation()
      .arguments({context: a.string()})
      .returns(a.customType({
        success: a.boolean().required(),
      }))
      .handler(a.handler.function(notifyPasswordChanged.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // First-time federated sign-ins that have no existing native account to link to still need a
  // permanent native Cognito username, because all app-owned data is keyed by the long-lived
  // native account's `sub`, not the disposable provider shadow user Cognito creates during the
  // OAuth callback. This mutation atomically claims that username, migrates the verified email,
  // links the provider identity onto the new native user, and mints the one-time silent re-auth
  // token the frontend uses to switch into that new account before creating Profile/ModuleSettings.
  claimNativeUsername: a.mutation()
      // `inviteCode` is required (and used up) while the closed beta runs.
      .arguments({username: a.string().required(), inviteCode: a.string()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Imports the caller's social-provider profile picture (their Cognito `picture` attribute) into
  // the storage bucket server-side and returns the key to store in Profile.profilePic. Used by the
  // onboarding wizard when the user keeps the provider picture instead of uploading their own.
  importProviderAvatar: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        profilePicPath: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  abandonFederatedSignup: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Lets an already-signed-in NATIVE user proactively attach an additional social login to
  // their own account (e.g. "connect Google" from Preferences). Mints a short-lived, single-use
  // token bound to the caller's own username -- carried through the OAuth redirect client-side
  // -- so linkAdditionalProvider can later prove the connect request really originated from
  // this account, without trusting anything else the client says.
  beginConnectProvider: a.mutation()
      .returns(a.customType({
        success: a.boolean().required(),
        nativeUsername: a.string(),
        token: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),

  // Called after the OAuth redirect completes (now authenticated as the brand-new federated
  // shadow user) to finish attaching that identity to the native account that requested it via
  // beginConnectProvider. Re-validates the token server-side before linking anything.
  linkAdditionalProvider: a.mutation()
      .arguments({nativeUsername: a.string().required(), token: a.string().required()})
      .returns(a.customType({
        success: a.boolean().required(),
        reason: a.string(),
        nativeUsername: a.string(),
        linkToken: a.string(),
      }))
      .handler(a.handler.function(linkFederatedAccount.getResource()))
      .authorization(allow => [allow.authenticated()]),
};
