import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../../generic/AmplifyModule';

export const defineAuthChallenge = defineModule({
    name: 'defineAuthChallenge',
    resource: defineFunction({
        name: 'defineAuthChallenge',
        entry: './src/handler.ts',
        resourceGroupName: 'auth',
    }),
});
