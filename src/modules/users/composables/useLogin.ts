import {ref} from 'vue';
import {signIn} from 'aws-amplify/auth';
import {useI18n} from 'vue-i18n';
import {useRouter} from 'vue-router';
import {usePendingVerificationStore} from '@/stores/pendingVerification';
import {captureHandledError} from '@/plugins/sentry';

export function useLogin() {
    const {t} = useI18n();
    const router = useRouter();
    const pendingVerification = usePendingVerificationStore();

    const identifier = ref('');
    const password = ref('');
    const loading = ref(false);
    const error = ref('');

    async function submitLogin() {
        loading.value = true;
        error.value = '';
        try {
            const result = await signIn({username: identifier.value.trim(), password: password.value});
            if (!result.isSignedIn && result.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
                pendingVerification.set(identifier.value.trim(), password.value);
                await router.push('/signup?unverified=1');
                return;
            }
            // Hub 'signedIn' fires → useAuth.checkStatus → navigation handled by caller
        } catch (err: any) {
            captureHandledError(err, {context: 'useLogin.signIn'});
            if (err.name === 'UserNotConfirmedException') {
                // Fallback for auth flows that still throw (e.g. USER_PASSWORD_AUTH)
                pendingVerification.set(identifier.value.trim(), password.value);
                await router.push('/signup?unverified=1');
                return;
            }
            error.value = err.message || t('auth.login.errorGeneric');
        } finally {
            loading.value = false;
        }
    }

    return {
        identifier,
        password,
        loading,
        error,
        submitLogin,
    };
}
