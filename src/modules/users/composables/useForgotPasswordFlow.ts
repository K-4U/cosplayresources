import {computed, ref, watch} from 'vue';
import {captureHandledError} from '@/plugins/sentry';
import {confirmResetPassword, resetPassword} from 'aws-amplify/auth';
import {useForm} from 'vee-validate';
import {useI18n} from 'vue-i18n';
import {z} from 'zod';
import {
    createEmailSchema,
    createVerificationCodeSchema,
    passwordFields,
    validateFields,
    withMatchingPasswords,
} from '@/modules/users/constants/authValidation';
import {validateOnceFlagged} from '@/utils/formValidation';
import {useResendCooldown} from '@/modules/users/composables/useResendCooldown';
import {useToastStore} from '@/stores/toast';
import {normalizeLanguage} from '@/plugins/i18n';

type RequestState = 'idle' | 'requested' | 'error';
type FlowMode = 'choice' | 'request' | 'confirm';

/** "Request" only needs the email; "confirm" needs email, code and new password together. */
const REQUEST_FIELDS = ['email'] as const;
const CONFIRM_FIELDS = ['confirmEmail', 'verificationCode', 'password', 'confirmPassword'] as const;

function isUserNotFoundError(error: unknown) {
    return typeof error === 'object'
        && error !== null
        && 'name' in error
        && typeof error.name === 'string'
        && error.name === 'UserNotFoundException';
}

function isRateLimitedError(error: unknown) {
    return typeof error === 'object'
        && error !== null
        && 'name' in error
        && typeof error.name === 'string'
        && ['LimitExceededException', 'TooManyRequestsException'].includes(error.name);
}

function isInvalidResetCodeError(error: unknown) {
    if (typeof error !== 'object' || error === null) return false;
    const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
    const message = 'message' in error && typeof error.message === 'string' ? error.message : '';

    return ['CodeMismatchException', 'ExpiredCodeException'].includes(name)
        || /confirmation code|invalid code|expired code/i.test(message);
}

// Every step here is self-contained (email, code and new password are always submitted together to
// Cognito) -- there is no server-side session linking a code to an email, so the UI must never rely on
// "remembered" state from a prior step to make a step work. This survives refreshes, opening the email
// link in a new tab, etc.
export function useForgotPasswordFlow() {
    const {t, locale} = useI18n();
    const toast = useToastStore();
    const {resendCooldown, isResendEnabled, startResendCountdown} = useResendCooldown();

    const mode = ref<FlowMode>('choice');

    const requestLoading = ref(false);
    const requestState = ref<RequestState>('idle');
    const requestError = ref('');

    const confirmLoading = ref(false);
    const confirmError = ref('');
    const resendLoading = ref(false);

    const schema = withMatchingPasswords(z.object({
        email: createEmailSchema(t),
        confirmEmail: createEmailSchema(t),
        verificationCode: createVerificationCodeSchema(t),
        ...passwordFields(t),
    }), t);

    const {defineField, errors, validateField, setFieldError, resetField} = useForm<z.infer<typeof schema>>({
        validationSchema: schema,
        initialValues: {email: '', confirmEmail: '', verificationCode: '', password: '', confirmPassword: ''},
    });
    const [email] = defineField('email', validateOnceFlagged);
    const [confirmEmail] = defineField('confirmEmail', validateOnceFlagged);
    const [verificationCode] = defineField('verificationCode', validateOnceFlagged);
    const [password] = defineField('password', validateOnceFlagged);
    const [confirmPassword] = defineField('confirmPassword', validateOnceFlagged);

    const requestSuccessMessage = computed(() => {
        return requestState.value === 'requested'
            ? t('auth.forgotPassword.columnA.successMessage')
            : '';
    });

    watch(verificationCode, (value) => {
        const sanitized = value.replace(/\D/g, '').slice(0, 6);
        if (sanitized !== value) verificationCode.value = sanitized;
    });

    function goToRequest() {
        requestError.value = '';
        requestState.value = 'idle';
        mode.value = 'request';
    }

    function goToConfirm() {
        confirmError.value = '';
        mode.value = 'confirm';
    }

    function backToChoice() {
        mode.value = 'choice';
    }

    async function requestReset() {
        if (!await validateFields(validateField, REQUEST_FIELDS)) return false;

        const normalizedEmail = email.value.trim();

        requestLoading.value = true;
        requestError.value = '';
        requestState.value = 'idle';

        try {
            await resetPassword({username: normalizedEmail, options: {clientMetadata: {language: normalizeLanguage(locale.value)}}});
            requestState.value = 'requested';
            confirmEmail.value = normalizedEmail;
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useForgotPasswordFlow.sendCode'});
            if (isUserNotFoundError(err)) {
                requestState.value = 'requested';
                confirmEmail.value = normalizedEmail;
                return true;
            }

            requestState.value = 'error';
            requestError.value = isRateLimitedError(err)
                ? t('auth.forgotPassword.columnA.error.rateLimited')
                : t('auth.forgotPassword.columnA.error.generic');
            toast.error(requestError.value);
            return false;
        } finally {
            requestLoading.value = false;
        }
    }

    async function resendCode() {
        const targetEmail = confirmEmail.value.trim();
        if (!targetEmail || !isResendEnabled.value) return false;

        resendLoading.value = true;
        confirmError.value = '';

        try {
            await resetPassword({username: targetEmail, options: {clientMetadata: {language: normalizeLanguage(locale.value)}}});
            startResendCountdown(false);
            toast.success(t('auth.forgotPassword.columnB.code.sent'));
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useForgotPasswordFlow.resendCode'});
            if (isUserNotFoundError(err)) {
                startResendCountdown(false);
                toast.success(t('auth.forgotPassword.columnB.code.sent'));
                return true;
            }

            confirmError.value = isRateLimitedError(err)
                ? t('auth.forgotPassword.columnA.error.rateLimited')
                : t('auth.forgotPassword.columnB.errorGeneric');
            toast.error(confirmError.value);
            return false;
        } finally {
            resendLoading.value = false;
        }
    }

    async function confirmReset() {
        if (!await validateFields(validateField, CONFIRM_FIELDS)) return false;

        const targetEmail = confirmEmail.value.trim();

        confirmLoading.value = true;
        confirmError.value = '';

        try {
            await confirmResetPassword({
                username: targetEmail,
                confirmationCode: verificationCode.value,
                newPassword: password.value,
            });
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useForgotPasswordFlow.confirmReset'});
            if (isInvalidResetCodeError(err)) {
                resetField('verificationCode');
                setFieldError('verificationCode', t('auth.forgotPassword.columnB.code.invalid'));
                toast.error(t('auth.forgotPassword.columnB.code.invalid'));
            } else if (err.name === 'InvalidPasswordException') {
                setFieldError('password', t('auth.errors.passwordPolicy'));
            } else {
                confirmError.value = t('auth.forgotPassword.columnB.errorGeneric');
                toast.error(confirmError.value);
            }
            return false;
        } finally {
            confirmLoading.value = false;
        }
    }

    // Step3Verify props: verificationCode, email=confirmEmail, resendCooldown, isResendEnabled, resendLoading.
    // Step4Password props use password + confirmPassword.
    return {
        mode,
        email,
        requestLoading,
        requestState,
        requestError,
        requestSuccessMessage,
        confirmEmail,
        verificationCode,
        password,
        confirmPassword,
        errors,
        confirmLoading,
        confirmError,
        resendCooldown,
        isResendEnabled,
        resendLoading,
        goToRequest,
        goToConfirm,
        backToChoice,
        requestReset,
        resendCode,
        confirmReset,
    };
}
