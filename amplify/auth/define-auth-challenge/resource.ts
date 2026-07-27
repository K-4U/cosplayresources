import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../AmplifyModule';

export const defineAuthChallenge = defineModule({
    name: 'defineAuthChallenge',
    resource: defineFunction({
        name: 'defineAuthChallenge',
        resourceGroupName: 'auth',
    }),
});
