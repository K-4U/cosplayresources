import {defineStorage} from '@aws-amplify/backend';
import {allReadOnlyGroups} from "../auth/resource";

export const storage = defineStorage({
    name: 'cosplayResourcesDrive',
    access: (allow) => ({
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
    })
});
