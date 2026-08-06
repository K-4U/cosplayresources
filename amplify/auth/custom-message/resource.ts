import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../AmplifyModule';

export const customMessage = defineModule({
    name: 'customMessage',
    resource: defineFunction({
        name: 'custom-message',
        resourceGroupName: 'auth',
        environment: {
            // AWS_BRANCH is injected by Amplify CI — undefined means local sandbox.
            // Update 'main' branch URL once the production domain is finalized.
            APP_BASE_URL: process.env.AWS_BRANCH === 'main' ? 'https://cosplayresources.nl' : 'http://localhost:5173',
        },
    }),
});
