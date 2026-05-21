import { defineStorage } from '@aws-amplify/backend';

export const storage = defineStorage({
  name: 'cosplayResourcesDrive',
  access: (allow) => ({
    'profile-pics/{entity_id}/*': [
      allow.authenticated.to(['read', 'write', 'delete']),
      allow.guest.to(['read']),
    ],
    'public/*': [
      allow.authenticated.to(['read', 'write', 'delete']),
      allow.guest.to(['read']),
    ],
  })
});
