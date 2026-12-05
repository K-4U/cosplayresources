import {defineAuth} from '@aws-amplify/backend';
import {defineModule} from '../modules/generic/AmplifyModule';
import {authPostInit, authProps} from '../modules/users/auth/config';

// Amplify only accepts `defineAuth` when it is CALLED from this exact path (`amplify/auth/resource.ts`), so this file is
// only the call. The configuration, the CDK escape hatches and everything else live in `modules/users/auth/`.
export const auth = defineModule({
  name: 'auth',
  resource: defineAuth(authProps),
  postInit: authPostInit,
});
