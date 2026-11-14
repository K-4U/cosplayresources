import {computed, ref, watch} from 'vue';
import {captureHandledError} from '@/plugins/sentry';
import {confirmResetPassword, resetPassword} from 'aws-amplify/auth';
import {useI18n} from 'vue-i18n';
import {useResendCooldown} from '@/modules/users/composables/useResendCooldown';
import {useToastStore} from '@/stores/toast';

type RequestState = 'idle' | 'requested' | 'error';
type FlowMode = 'choice' | 'request' | 'confirm';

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
    const {t} = useI18n();
    const toast = useToastStore();
    const {resendCooldown, isResendEnabled, startResendCountdown} = useResendCooldown();

    const mode = ref<FlowMode>('choice');

    const email = ref('');
    const requestLoading = ref(false);
    const requestState = ref<RequestState>('idle');
    const requestError = ref('');

    const confirmEmail = ref('');
    const verificationCode = ref('');
    const newPassword = ref('');
    const confirmNewPassword = ref('');
    const confirmLoading = ref(false);
    const confirmError = ref('');
    const resendLoading = ref(false);

    const requestSuccessMessage = computed(() => {
        return requestState.value === 'requested'
            ? t('auth.forgotPassword.columnA.successMessage')
            : '';
    });
    const passwordsMatch = computed(() => newPassword.value === confirmNewPassword.value);
    const canSubmitReset = computed(() => {
        return confirmEmail.value.trim() !== ''
            && verificationCode.value.length === 6
            && newPassword.value.length >= 8
            && passwordsMatch.value;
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

    async function requestReset(nextEmail = email.value) {
        const normalizedEmail = nextEmail.trim();
        if (!normalizedEmail) return false;

        requestLoading.value = true;
        requestError.value = '';
        requestState.value = 'idle';

        try {
            await resetPassword({username: normalizedEmail});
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
                ? t('auth.forgotPassword.columnA.errorRateLimited')
                : t('auth.forgotPassword.columnA.errorGeneric');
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
            await resetPassword({username: targetEmail});
            startResendCountdown(false);
            toast.success(t('auth.forgotPassword.columnB.codeSent'));
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useForgotPasswordFlow.resendCode'});
            if (isUserNotFoundError(err)) {
                startResendCountdown(false);
                toast.success(t('auth.forgotPassword.columnB.codeSent'));
                return true;
            }

            confirmError.value = isRateLimitedError(err)
                ? t('auth.forgotPassword.columnA.errorRateLimited')
                : t('auth.forgotPassword.columnB.errorGeneric');
            toast.error(confirmError.value);
            return false;
        } finally {
            resendLoading.value = false;
        }
    }

    async function confirmReset() {
        const targetEmail = confirmEmail.value.trim();
        if (!canSubmitReset.value) return false;

        confirmLoading.value = true;
        confirmError.value = '';

        try {
            await confirmResetPassword({
                username: targetEmail,
                confirmationCode: verificationCode.value,
                newPassword: newPassword.value,
            });
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useForgotPasswordFlow.confirmReset'});
            if (isInvalidResetCodeError(err)) {
                verificationCode.value = '';
                confirmError.value = t('auth.forgotPassword.columnB.codeInvalid');
            } else {
                confirmError.value = t('auth.forgotPassword.columnB.errorGeneric');
            }

            toast.error(confirmError.value);
            return false;
        } finally {
            confirmLoading.value = false;
        }
    }

    // Step3Verify props: verificationCode, email=confirmEmail, resendCooldown, isResendEnabled, resendLoading.
    // Step4Password props use newPassword + confirmNewPassword.
    return {
        mode,
        email,
        requestLoading,
        requestState,
        requestError,
        requestSuccessMessage,
        confirmEmail,
        verificationCode,
        newPassword,
        confirmNewPassword,
        passwordsMatch,
        canSubmitReset,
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
