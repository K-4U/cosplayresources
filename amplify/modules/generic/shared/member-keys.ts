/**
 * S3 key layout of files that belong to ONE signed-in member (avatars, tip images). Single source of truth for the
 * storage rules (amplify/modules/generic/storage/), the group-role policies and the frontend (imported through the `@amplify/*` alias).
 * Keep this file free of CDK/AWS imports so it stays safe to bundle in the browser.
 *
 *   profile-pics/{identityId}/<file>             the member's avatar uploads
 *   public/tips/images/{identityId}/<uuid>.<ext>  images the member added to a tip
 *
 * `{identityId}` is the Cognito IDENTITY POOL id ("<region>:<uuid>", `fetchAuthSession().identityId`), NOT the user pool
 * `sub`: the identity id is the only value IAM can compare against (`${cognito-identity.amazonaws.com:sub}`), which is
 * what makes "write only into your own folder" enforceable. (The link-federated-account Lambda imports social avatars
 * under `profile-pics/{user pool sub}/` with its own S3 grant; a member can never write there.)
 * Everything is public through the CDN; the folder only decides who may WRITE and DELETE.
 */

export const AVATAR_PREFIX = 'profile-pics/';
export const TIP_IMAGE_PREFIX = 'public/tips/images/';

/** Prefixes whose first path part below them is the owner's identity id. */
export const MEMBER_OWNED_PREFIXES = [AVATAR_PREFIX, TIP_IMAGE_PREFIX] as const;

/** The `defineStorage` path of a member-owned prefix: Amplify swaps `{entity_id}` for the caller's identity id. */
export const memberOwnedStoragePath = (prefix: string): string => `${prefix}{entity_id}/*`;

export const avatarKey = (identityId: string, fileName: string): string => `${AVATAR_PREFIX}${identityId}/${fileName}`;

export const tipImageKey = (identityId: string, fileName: string): string => `${TIP_IMAGE_PREFIX}${identityId}/${fileName}`;
