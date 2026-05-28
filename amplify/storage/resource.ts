import {defineStorage} from '@aws-amplify/backend';
import {type AmplifyModule} from '../AmplifyModule';
import {allReadOnlyGroups} from '../auth/resource';

type StorageResource = ReturnType<typeof defineStorage>;

export const storage: AmplifyModule<StorageResource> = {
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
        allow.groups(allReadOnlyGroups).to(['read']),
      ],
      'public/*': [
        allow.authenticated.to(['read', 'write']),
        allow.guest.to(['read']),
        allow.groups(['Admin']).to(['read', 'write', 'delete']),
        allow.groups(allReadOnlyGroups).to(['read']),
      ],
    }),
  }),
};

