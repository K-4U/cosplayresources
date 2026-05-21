import {defineFunction} from '@aws-amplify/backend';

export const postAuthentication = defineFunction({
  name: 'postAuthentication',
  resourceGroupName: 'auth',
});

