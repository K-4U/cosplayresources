import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {toTypedSchema} from '@vee-validate/zod';
import {useForm} from 'vee-validate';
import {z} from 'zod';
import {captureHandledError} from '@/plugins/sentry';
import {
    autoSignIn,
    confirmSignUp,
    fetchAuthSession,
    getCurrentUser,
    resendSignUpCode,
    signIn,
    signUp,
} from 'aws-amplify/auth';
import {uploadData} from 'aws-amplify/storage';
import {useI18n} from 'vue-i18n';
import {useRouter} from 'vue-router';
import {useData} from '@/composables/useData';
import {
    DEFAULT_APP_LANGUAGE,
    DEFAULT_NAV_LAYOUT,
    FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY,
    useSettingsStore,
} from '@/stores/settings';
import type {AppLanguage, NavLayout} from '@/stores/settings';
import {useToastStore} from '@/stores/toast';
import {usePendingVerificationStore} from '@/stores/pendingVerification';
import {
    createEmailSchema,
    createVerificationCodeSchema,
    identityFields,
    passwordFields,
    usernameFields,
    validateFields,
    withMatchingPasswords,
} from '@/modules/users/constants/authValidation';
import {validateOnceFlagged} from '@/utils/formValidation';
import {getDefaultAvatarUrl} from '@/modules/users/constants/signup';
import {useResendCooldown} from '@/modules/users/composables/useResendCooldown';
import {useUsernameAvailability} from '@/modules/users/composables/useUsernameAvailability';

/** Only username + email — no passwords ever touch storage */
const PENDING_SIGNUP_KEY = 'cosplay_pending_signup';

interface PendingSignup {
    username: string;
    email: string;
}

/** The fields each wizard step asks for; "Next" only validates the current step's. Step 5 (avatar) is optional. */
const STEP_FIELDS = {
    1: ['username', 'email'],
    2: ['password', 'confirmPassword'],
    3: ['verificationCode'],
    4: ['nickname', 'pronouns'],
} as const;

type SignupField = (typeof STEP_FIELDS)[keyof typeof STEP_FIELDS][number];

const supportedLanguages: AppLanguage[] = ['en', 'nl'];

function getDefaultSignupLanguage(): AppLanguage {
    if (typeof navigator === 'undefined') return DEFAULT_APP_LANGUAGE;

    const browserLanguage = navigator.language.toLowerCase().split('-')[0];
    return supportedLanguages.includes(browserLanguage as AppLanguage)
        ? browserLanguage as AppLanguage
        : DEFAULT_APP_LANGUAGE;
}

export function useSignupFlow() {
    const {t} = useI18n();
    const toast = useToastStore();
    const client = useData();
    const settings = useSettingsStore();
    const router = useRouter();
    const pendingVerification = usePendingVerificationStore();

    const step = ref(1);
    const loading = ref(false);
    const error = ref('');

    const emailSchema = createEmailSchema(t);
    const schema = withMatchingPasswords(z.object({
        ...usernameFields(t),
        email: emailSchema,
        ...passwordFields(t),
        verificationCode: createVerificationCodeSchema(t),
        ...identityFields(t),
    }), t);

    const {defineField, errors, setFieldError, validateField} = useForm<z.infer<typeof schema>>({
        validationSchema: toTypedSchema(schema),
        initialValues: {username: '', email: '', password: '', confirmPassword: '', verificationCode: '', nickname: '', pronouns: ''},
    });

    // Username and email show their format errors live (they sit next to availability feedback); the rest stay quiet until "Next" flags them.
    const [username] = defineField('username');
    const [email] = defineField('email');
    const [verificationCode] = defineField('verificationCode', validateOnceFlagged);
    const [password] = defineField('password', validateOnceFlagged);
    const [confirmPassword] = defineField('confirmPassword', validateOnceFlagged);
    const [nickname] = defineField('nickname', validateOnceFlagged);
    const [pronouns] = defineField('pronouns', validateOnceFlagged);

    const {normalizedUsername, usernameStatus, usernameSuggestions} = useUsernameAvailability(username);

    const emailStatus = ref<'idle' | 'checking' | 'available' | 'taken'>('idle');
    let emailCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let emailCheckSeq = 0;
    const turnstileToken = ref('');

    const language = ref<AppLanguage>(getDefaultSignupLanguage());
    const navLayout = ref<NavLayout>(DEFAULT_NAV_LAYOUT);

    const customAvatarFile = ref<File | null>(null);
    const defaultAvatarPreview = computed(() => {
        return pronouns.value ? getDefaultAvatarUrl(pronouns.value) : '/avatars/other.svg';
    });

    const {resendCooldown, isResendEnabled, startResendCountdown} = useResendCooldown();

    // Step order: 1=username+email+captcha, 2=password->signUp, 3=verify->signIn, 4=identity, 5=avatar
    // Step 1 also waits on the server-side availability checks and the captcha; every other step is gated by its schema on "Next".
    const canProceedCurrent = computed(() => {
        if (step.value !== 1) return true;
        return usernameStatus.value === 'available'
            && emailStatus.value === 'available'
            && !!turnstileToken.value;
    });

    watch(email, (value) => {
        if (emailCheckTimer) clearTimeout(emailCheckTimer);
        emailCheckSeq += 1;

        if (!emailSchema.safeParse(value).success) {
            emailStatus.value = 'idle';
            return;
        }

        emailStatus.value = 'checking';

        const seq = emailCheckSeq;
        emailCheckTimer = setTimeout(async () => {
            try {
                const {data} = await client.queries.checkAvailability({email: value.trim()});
                if (seq !== emailCheckSeq) return;
                emailStatus.value = data?.emailAvailable ? 'available' : 'taken';
            } catch (err) {
                captureHandledError(err, {context: 'useSignupFlow.emailCheck'});
                if (seq === emailCheckSeq) emailStatus.value = 'idle';
            }        }, 600);
    });

    watch(verificationCode, (value) => {
        const sanitized = value.replace(/\D/g, '').slice(0, 6);
        if (sanitized !== value) {
            verificationCode.value = sanitized;
        }
    });

    /** A failure that is not tied to one field: shown in the wizard's alert and as a toast. */
    function reportError(message: string) {
        error.value = message;
        toast.error(message);
    }

    /** A server-side rejection of one field: shown under that field and as a toast. */
    function rejectField(field: SignupField, message: string) {
        setFieldError(field, message);
        toast.error(message);
    }

    /** Step 2: collect real password then call signUp — no temp password ever created */
    async function submitPasswordAndSignupStep() {
        loading.value = true;
        error.value = '';

        try {
            await signUp({
                username: normalizedUsername.value,
                password: password.value,
                options: {
                    userAttributes: {
                        email: email.value.trim(),
                        'custom:passwordSetAt': new Date().toISOString(),
                    },
                    autoSignIn: true,
                    clientMetadata: {turnstileToken: turnstileToken.value},
                },
            });
            turnstileToken.value = '';
            sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify({
                username: normalizedUsername.value,
                email: email.value.trim(),
            } satisfies PendingSignup));
            startResendCountdown(false);
            step.value = 3;
        } catch (err: any) {
            captureHandledError(err, {context: 'useSignupFlow.signUp'});
            const isEmailConflict = err.name === 'AliasExistsException' || (err.message && /email/i.test(err.message));
            const isUsernameTaken = err.name === 'UsernameExistsException';

            if (isUsernameTaken) {
                // The Cognito user exists. Try to resend the confirmation code.
                // If that works, the user is unconfirmed — take them to the verify step.
                // If it throws "already confirmed" the username is genuinely taken by someone else.
                try {
                    await resendSignUpCode({username: normalizedUsername.value});
                    // User is unconfirmed — treat as a resumption of their own signup
                    sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify({
                        username: normalizedUsername.value,
                        email: email.value.trim(),
                    } satisfies PendingSignup));
                    startResendCountdown(true); // code just resent, no extra wait
                    turnstileToken.value = '';
                    step.value = 3;
                    return;
                } catch (err) {
                    captureHandledError(err, {context: 'useSignupFlow.resendSignUpCode'});
                    // User is confirmed (truly taken) — go back to step 1
                    usernameStatus.value = 'taken';
                    usernameSuggestions.value = [];
                    step.value = 1;
                    rejectField('username', t('auth.signupWizard.usernameTaken'));
                    return;
                }
            } else if (isEmailConflict) {
                step.value = 1;
                rejectField('email', t('auth.signup.emailAlreadyExists'));
            } else if (err.name === 'InvalidPasswordException') {
                rejectField('password', err.message || t('auth.signup.errorGeneric'));
            } else {
                reportError(err.message || t('auth.signup.errorGeneric'));
            }
        } finally {
            loading.value = false;
        }
    }

    /** Step 3: confirm email code, then sign in */
    async function submitVerificationStep() {
        loading.value = true;
        error.value = '';

        try {
            await confirmSignUp({
                username: normalizedUsername.value,
                confirmationCode: verificationCode.value,
            });
            sessionStorage.removeItem(PENDING_SIGNUP_KEY);

            if (pendingVerification.password) {
                // Arrived via login redirect (UserNotConfirmedException) — sign in with stored credentials
                const un = pendingVerification.username;
                const pw = pendingVerification.password;
                pendingVerification.clear();
                await signIn({username: un, password: pw});
            } else {
                // Normal fresh-signup flow — autoSignIn uses the session created by signUp
                try {
                    await autoSignIn();
                } catch (err) {
                    captureHandledError(err, {context: 'useSignupFlow.autoSignIn'});
                    // autoSignIn unavailable (e.g. page was refreshed after signUp, losing that session)
                    toast.success(t('auth.signup.emailVerified'));
                    await router.push('/login?verified=1');
                    return;
                }
            }

            if (!nickname.value) nickname.value = normalizedUsername.value;
            step.value = 4;
        } catch (err: any) {
            captureHandledError(err, {context: 'useSignupFlow.confirmSignUp'});
            rejectField('verificationCode', err.message || t('auth.signup.errorGeneric'));
        } finally {
            loading.value = false;
        }
    }

    async function resendCode() {
        if (!normalizedUsername.value || !isResendEnabled.value) return;
        loading.value = true;
        error.value = '';
        try {
            await resendSignUpCode({username: normalizedUsername.value});
            toast.success(t('auth.signup.codeSent'));
            startResendCountdown(false);
        } catch (err: any) {
            captureHandledError(err, {context: 'useSignupFlow.resendCode'});
            reportError(err.message || t('auth.signup.errorGeneric'));
        } finally {
            loading.value = false;
        }
    }

    /**
     * Restore a pending verification from either the Pinia handoff store or sessionStorage.
     * @param immediate - true means resend is enabled straight away (returning user path)
     */
    function restorePendingSignup(immediate: boolean): boolean {
        if (pendingVerification.username) {
            username.value = pendingVerification.username;
            startResendCountdown(true);
            step.value = 3;
            return true;
        }
        try {
            const raw = sessionStorage.getItem(PENDING_SIGNUP_KEY);
            if (!raw) return false;
            const pending = JSON.parse(raw) as PendingSignup;
            username.value = pending.username;
            email.value = pending.email;
            startResendCountdown(immediate);
            step.value = 3;
            return true;
        } catch (err) {
            captureHandledError(err, {context: 'useSignupFlow.restorePendingSignup'});
            sessionStorage.removeItem(PENDING_SIGNUP_KEY);
            return false;
        }
    }

    async function finishSetup(skipCustomAvatar = false) {
        loading.value = true;
        error.value = '';

        try {
            const {userId} = await getCurrentUser();
            const {identityId} = await fetchAuthSession();
            if (!identityId) throw new Error('Missing identityId for upload path');

            let profilePicPath: string;

            if (!skipCustomAvatar && customAvatarFile.value) {
                const sanitized = customAvatarFile.value.name.replace(/\s+/g, '-');
                profilePicPath = `profile-pics/${identityId}/${Date.now()}-${sanitized}`;
                await uploadData({
                    path: profilePicPath,
                    data: customAvatarFile.value,
                    options: {contentType: customAvatarFile.value.type || 'application/octet-stream'},
                }).result;
            } else {
                const svgUrl = getDefaultAvatarUrl(pronouns.value);
                const svgContent = await (await fetch(svgUrl)).text();
                profilePicPath = `profile-pics/${identityId}/default-avatar.svg`;
                await uploadData({
                    path: profilePicPath,
                    data: svgContent,
                    options: {contentType: 'image/svg+xml'},
                }).result;
            }

            const authClient = useData({authMode: 'userPool'});
            await authClient.models.Profile.create({
                userId,
                username: normalizedUsername.value,
                nickname: nickname.value.trim(),
                pronouns: pronouns.value,
                profilePic: profilePicPath,
            });

            const {data: existingSettings} = await authClient.models.UserSettings.get({userId}, {authMode: 'userPool'});
            if (existingSettings) {
                await authClient.models.UserSettings.update({
                    userId,
                    language: language.value,
                    navLayout: navLayout.value,
                    hasSeenPreferencesHint: false,
                }, {authMode: 'userPool'});
            } else {
                await authClient.models.UserSettings.create({
                    userId,
                    language: language.value,
                    navLayout: navLayout.value,
                    hasSeenPreferencesHint: false,
                }, {authMode: 'userPool'});
            }

            settings.language = language.value;
            settings.navLayout = navLayout.value;
            settings.hasSeenPreferencesHint = false;

            sessionStorage.setItem(FIRST_LOGIN_PREFERENCES_BANNER_TRIGGER_KEY, '1');

            toast.success(t('auth.signup.successMessage'));
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useSignupFlow.finishSetup'});
            reportError(err.message || t('auth.signup.errorGeneric'));
            return false;
        } finally {
            loading.value = false;
        }
    }

    async function nextStep() {
        error.value = '';

        if (!await validateFields(validateField, STEP_FIELDS[step.value as keyof typeof STEP_FIELDS] ?? [])) return;

        if (step.value === 1 || step.value === 4) {
            step.value += 1;
        } else if (step.value === 2) {
            await submitPasswordAndSignupStep();
        } else if (step.value === 3) {
            await submitVerificationStep();
        }
    }

    onBeforeUnmount(() => {
        if (emailCheckTimer) clearTimeout(emailCheckTimer);
    });

    return {
        step,
        loading,
        error,
        username,
        usernameStatus,
        usernameSuggestions,
        email,
        emailStatus,
        turnstileToken,
        verificationCode,
        password,
        confirmPassword,
        nickname,
        pronouns,
        language,
        navLayout,
        customAvatarFile,
        defaultAvatarPreview,
        resendCooldown,
        isResendEnabled,
        errors,
        canProceedCurrent,
        nextStep,
        finishSetup,
        restorePendingSignup,
        resendCode,
    };
}
