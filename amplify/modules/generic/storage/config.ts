import type {defineStorage} from '@aws-amplify/backend';
import {allGroups} from '#modules/users/auth/groups';
import {grantMembersOwnFolders} from './member-access';

/** Every group except Admin: they get read here and their per-user write/delete from `grantMembersOwnFolders`. */
const memberGroups = allGroups.filter(group => group !== 'Admin');

/**
 * The drive bucket's configuration. Amplify only accepts the `defineStorage(...)` CALL in `amplify/storage/resource.ts`
 * (import-path check), so that file is a thin wrapper around this object and `storagePostInit`.
 */
export const storageProps: Parameters<typeof defineStorage>[0] = {
  name: 'cosplayResourcesDrive',
  access: (allow) => ({
    'screenshots/*': [
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Admin']).to(['read', 'write', 'delete']),
    ],
    // Member-owned folders. `{entity_id}` is only ENFORCED per user by `allow.entity('identity')`; in every other
    // rule (guest, authenticated, groups) Amplify turns it into `*`, so those rules must never carry write/delete.
    // Members who are in a group (all of them) assume the group role, which is why `grantMembersOwnFolders` (postInit)
    // adds the same per-user write/delete to the group roles. Key layout: amplify/modules/generic/shared/member-keys.ts.
    'profile-pics/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Admin']).to(['read', 'write', 'delete']),
      allow.groups(memberGroups).to(['read']),
    ],
    // Images inside tips. Replaces the former `public/*` rule (nothing else lives under `public/`).
    'public/tips/images/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Admin']).to(['read', 'write', 'delete']),
      allow.groups(memberGroups).to(['read']),
    ],
    // Images inside news items; only staff write news, which the group-role grant (member-access.ts) limits to their own folder.
    'public/news/images/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Admin']).to(['read', 'write', 'delete']),
      allow.groups(memberGroups).to(['read']),
    ],
    // Originals are never served by the CDN (blocked in amplify/modules/generic/hosting/cdn.ts); only staff upload/read them.
    'featured/originals/*': [
      allow.groups(['Admin', 'Moderator']).to(['read', 'write']),
    ],
    // Resized WebP variants are public, immutable and written only by the resize Lambda (CDK grant).
    'featured/resized/*': [
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Admin', 'Moderator']).to(['read']),
    ],
  }),
};

/** Per-user write/delete for the member groups' roles, run after `defineBackend()` (see `grantMembersOwnFolders`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function storagePostInit(backend: any): void {
  grantMembersOwnFolders(
    backend.storage.resources.bucket,
    memberGroups.map(group => backend.auth.resources.groups[group].role),
  );
}
