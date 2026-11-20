import {defineStorage} from '@aws-amplify/backend';
import {defineModule} from '../AmplifyModule';
import {allGroups} from '../auth/resource';

export const storage = defineModule({
  name: 'storage',
  resource: defineStorage({
    name: 'cosplayResourcesDrive',
    access: (allow) => ({
      'screenshots/*': [
        allow.guest.to(['read']),
        allow.authenticated.to(['read']),
        allow.groups(['Admin']).to(['read', 'write', 'delete']),
      ],
      'profile-pics/{entity_id}/*': [
        allow.authenticated.to(['read', 'write']),
        allow.guest.to(['read']),
        allow.groups(['Admin']).to(['read', 'write', 'delete']),
        allow.groups(allGroups.filter(group => group !== 'Admin')).to(['read', 'write']),
      ],
      // Originals are never served by the CDN (blocked in amplify/custom/cdn.ts); only staff upload/read them.
      'featured/originals/*': [
        allow.groups(['Admin', 'Moderator']).to(['read', 'write']),
      ],
      // Resized WebP variants are public, immutable and written only by the resize Lambda (CDK grant).
      'featured/resized/*': [
        allow.guest.to(['read']),
        allow.authenticated.to(['read']),
        allow.groups(['Admin', 'Moderator']).to(['read']),
      ],
      'public/*': [
        allow.authenticated.to(['read', 'write']),
        allow.guest.to(['read']),
        allow.groups(['Admin']).to(['read', 'write', 'delete']),
      ],
    }),
  }),
});

