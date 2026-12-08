/**
 * S3 key layout of files that belong to ONE signed-in member (avatars, tip images). Single source of truth for the
 * storage rules (amplify/modules/generic/storage/), the group-role policies and the frontend (imported through the `@amplify/*` alias).
 * Keep this file free of CDK/AWS imports so it stays safe to bundle in the browser.
 *
 *   profile-pics/{identityId}/<file>             the member's avatar uploads
 *   public/tips/images/{identityId}/<uuid>.<ext>  images the member added to a tip
 *   public/news/images/{identityId}/<uuid>.<ext>  images a moderator/admin added to a news item
 *
 * `{identityId}` is the Cognito IDENTITY POOL id ("<region>:<uuid>", `fetchAuthSession().identityId`), NOT the user pool
 * `sub`: the identity id is the only value IAM can compare against (`${cognito-identity.amazonaws.com:sub}`), which is
 * what makes "write only into your own folder" enforceable. (The link-federated-account Lambda imports social avatars
 * under `profile-pics/{user pool sub}/` with its own S3 grant; a member can never write there.)
 * Everything is public through the CDN; the folder only decides who may WRITE and DELETE.
 */

/**
 * S3 user metadata on every uploaded file (S3 sends it as `x-amz-meta-uploader`): the user pool `sub` (= `Profile.userId`)
 * of whoever uploaded it. Files that are derived from an upload (the featured resizes) copy it. The storage metrics read
 * it; files without it (older, or written by the system) are attributed by their key and the rows that refer to them.
 */
export const UPLOADER_METADATA_KEY = 'uploader';

export const AVATAR_PREFIX = 'profile-pics/';
export const TIP_IMAGE_PREFIX = 'public/tips/images/';
export const NEWS_IMAGE_PREFIX = 'public/news/images/';

/** Prefixes whose first path part below them is the owner's identity id. */
export const MEMBER_OWNED_PREFIXES = [AVATAR_PREFIX, TIP_IMAGE_PREFIX, NEWS_IMAGE_PREFIX] as const;

/** The `defineStorage` path of a member-owned prefix: Amplify swaps `{entity_id}` for the caller's identity id. */
export const memberOwnedStoragePath = (prefix: string): string => `${prefix}{entity_id}/*`;

export const avatarKey = (identityId: string, fileName: string): string => `${AVATAR_PREFIX}${identityId}/${fileName}`;

export const tipImageKey = (identityId: string, fileName: string): string => `${TIP_IMAGE_PREFIX}${identityId}/${fileName}`;

export const newsImageKey = (identityId: string, fileName: string): string => `${NEWS_IMAGE_PREFIX}${identityId}/${fileName}`;
