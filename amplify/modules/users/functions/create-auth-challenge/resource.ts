import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '#modules/generic/AmplifyModule';

export const createAuthChallenge = defineModule({
    name: 'createAuthChallenge',
    resource: defineFunction({
        name: 'createAuthChallenge',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
    }),
});
