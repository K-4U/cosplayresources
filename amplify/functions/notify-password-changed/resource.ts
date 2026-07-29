import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../AmplifyModule';

export const notifyPasswordChanged = defineModule({
    name: 'notifyPasswordChanged',
    resource: defineFunction({name: 'notify-password-changed', resourceGroupName: 'data'}),
});
