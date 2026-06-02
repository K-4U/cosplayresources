import {defineStorage} from '@aws-amplify/backend';
import {defineModule} from '../AmplifyModule';
import {allNonAdminGroups, allReadOnlyGroups} from '../auth/resource';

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
        allow.groups(allNonAdminGroups).to(['read', 'write']),
      ],
      'public/*': [
        allow.authenticated.to(['read', 'write']),
        allow.guest.to(['read']),
        allow.groups(['Admin']).to(['read', 'write', 'delete']),
        allow.groups(allReadOnlyGroups).to(['read']),
      ],
    }),
  }),
});

