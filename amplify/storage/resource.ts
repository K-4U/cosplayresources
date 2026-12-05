import {defineStorage} from '@aws-amplify/backend';
import {defineModule} from '../modules/generic/AmplifyModule';
import {storagePostInit, storageProps} from '../modules/generic/storage/config';

// Amplify only accepts `defineStorage` when it is CALLED from this exact path (`amplify/storage/resource.ts`), so this
// file is only the call. The access rules and the CDK grants live in `modules/generic/storage/`.
export const storage = defineModule({
  name: 'storage',
  resource: defineStorage(storageProps),
  postInit: storagePostInit,
});
