import {ref} from 'vue';
import {signIn, signInWithRedirect} from 'aws-amplify/auth';
import {useI18n} from 'vue-i18n';
import {useRouter} from 'vue-router';
import {usePendingVerificationStore} from '@/stores/pendingVerification';
import outputs from '../../../../amplify_outputs.json';

export type SocialProvider = 'Google' | 'Facebook' | 'Amazon' | 'Apple';

interface ProviderConfig {
    label: string;
    icon: string;
    amplifyName: SocialProvider;
}

const PROVIDER_META: Record<string, Omit<ProviderConfig, 'label'>> = {
    GOOGLE: {icon: 'mdi:google', amplifyName: 'Google'},
    FACEBOOK: {icon: 'mdi:facebook', amplifyName: 'Facebook'},
    SIGN_IN_WITH_APPLE: {icon: 'mdi:apple', amplifyName: 'Apple'},
    LOGIN_WITH_AMAZON: {icon: 'mdi:package-variant-closed', amplifyName: 'Amazon'},
};

export function useLogin() {
    const {t} = useI18n();
    const router = useRouter();
    const pendingVerification = usePendingVerificationStore();

    const identifier = ref('');
    const password = ref('');
    const loading = ref(false);
    const socialLoading = ref<SocialProvider | null>(null);
    const error = ref('');

    // Derive enabled social providers from the generated amplify outputs
    const rawOutputs = outputs as any;
    const enabledKeys: string[] = rawOutputs?.auth?.oauth?.identity_providers ?? [];
    const socialProviders: ProviderConfig[] = enabledKeys
        .filter(k => PROVIDER_META[k])
        .map(k => ({
            ...PROVIDER_META[k],
            label: t(`auth.login.continueWith.${k.toLowerCase()}`),
        }));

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

    async function loginWithProvider(provider: SocialProvider) {
        socialLoading.value = provider;
        error.value = '';
        try {
            await signInWithRedirect({provider});
        } catch (err: any) {
            error.value = err.message || t('auth.login.errorGeneric');
            socialLoading.value = null;
        }
    }

    return {
        identifier,
        password,
        loading,
        socialLoading,
        error,
        socialProviders,
        submitLogin,
        loginWithProvider,
    };
}
