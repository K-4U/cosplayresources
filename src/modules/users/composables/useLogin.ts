import {ref} from 'vue';
import {confirmSignIn, signIn, signOut} from 'aws-amplify/auth';
import {useForm} from 'vee-validate';
import {useI18n} from 'vue-i18n';
import {useRouter} from 'vue-router';
import {z} from 'zod';
import {createExistingPasswordSchema} from '@/modules/users/constants/authValidation';
import {authErrorMessage} from '@/modules/users/utils/authErrors';
import {TOTP_LENGTH, totpDigits} from '@/modules/users/utils/totp';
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
        validationSchema: schema,
        initialValues: {identifier: '', password: ''},
    });
    const [identifier] = defineField('identifier', validateOnceFlagged);
    const [password] = defineField('password', validateOnceFlagged);

    const loading = ref(false);
    const error = ref('');
    // Second step of a native login for an account with two-step verification on.
    const totpStep = ref(false);
    const totpCode = ref('');
    // Set once the code was accepted: `finish` and the form's own submit can both fire for one code, and a second
    // `confirmSignIn` for an already answered challenge fails, which would show "wrong code" on a successful sign-in.
    let totpAccepted = false;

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
            if (!result.isSignedIn && result.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_TOTP_CODE') {
                totpAccepted = false;
                totpStep.value = true;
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

    async function submitTotp() {
        if (loading.value || totpAccepted) return;
        const code = totpDigits(totpCode.value);
        if (code.length !== TOTP_LENGTH) {
            error.value = t('auth.login.totp.codeLength', {count: TOTP_LENGTH});
            return;
        }
        loading.value = true;
        error.value = '';
        try {
            await confirmSignIn({challengeResponse: code});
            totpAccepted = true;
            // Hub 'signedIn' fires, as for a login without a second step.
        } catch (err: any) {
            if (err.name === 'CodeMismatchException' || err.name === 'ExpiredCodeException') {
                error.value = t('auth.login.totp.wrongCode');
                totpCode.value = '';
            } else {
                captureHandledError(err, {context: 'useLogin.confirmTotp'});
                error.value = authErrorMessage(err, t, t('auth.login.errorGeneric'));
            }
        } finally {
            loading.value = false;
        }
    }

    /** Back to the password step: ends the half-finished sign-in so a new attempt starts clean. */
    async function cancelTotp() {
        totpStep.value = false;
        totpAccepted = false;
        totpCode.value = '';
        error.value = '';
        try {
            await signOut();
        } catch (err) {
            captureHandledError(err, {context: 'useLogin.cancelTotp'});
        }
    }

    return {
        totpStep,
        totpCode,
        submitTotp,
        cancelTotp,
        identifier,
        password,
        errors,
        loading,
        error,
        submitLogin,
    };
}
