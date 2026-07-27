import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../AmplifyModule';

export const createAuthChallenge = defineModule({
    name: 'createAuthChallenge',
    resource: defineFunction({
        name: 'createAuthChallenge',
        resourceGroupName: 'auth',
    }),
});
