import {ref} from 'vue';
import {toTypedSchema} from '@vee-validate/zod';
import {signIn} from 'aws-amplify/auth';
import {useForm} from 'vee-validate';
import {useI18n} from 'vue-i18n';
import {useRouter} from 'vue-router';
import {z} from 'zod';
import {createExistingPasswordSchema} from '@/modules/users/constants/authValidation';
import {authErrorMessage} from '@/modules/users/utils/authErrors';
import {validateOnceFlagged} from '@/utils/formValidation';
import {usePendingVerificationStore} from '@/stores/pendingVerification';
import {captureHandledError} from '@/plugins/sentry';

export function useLogin() {
    const {t} = useI18n();
    const router = useRouter();
    const pendingVerification = usePendingVerificationStore();

    const schema = z.object({
        identifier: z.string().trim().min(1, t('auth.validation.identifierRequired')),
        password: createExistingPasswordSchema(t),
    });
    const {defineField, errors, validate} = useForm<z.infer<typeof schema>>({
        validationSchema: toTypedSchema(schema),
        initialValues: {identifier: '', password: ''},
    });
    const [identifier] = defineField('identifier', validateOnceFlagged);
    const [password] = defineField('password', validateOnceFlagged);

    const loading = ref(false);
    const error = ref('');

    async function submitLogin() {
        if (!(await validate()).valid) return;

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
            error.value = authErrorMessage(err, t, t('auth.login.errorGeneric'));
        } finally {
            loading.value = false;
        }
    }

    return {
        identifier,
        password,
        errors,
        loading,
        error,
        submitLogin,
    };
}
