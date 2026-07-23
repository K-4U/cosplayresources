import {computed, onBeforeUnmount, ref, watch} from 'vue';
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

/** Only username + email — no passwords ever touch storage */
const PENDING_SIGNUP_KEY = 'cosplay_pending_signup';

interface PendingSignup {
    username: string;
    email: string;
}

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getDefaultAvatarUrl(pronouns: string) {
    if (pronouns === 'he/him') return '/avatars/he-him.svg';
    if (pronouns === 'she/her') return '/avatars/she-her.svg';
    if (pronouns === 'they/them') return '/avatars/they-them.svg';
    return '/avatars/other.svg';
}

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

    const username = ref('');
    const usernameStatus = ref<UsernameStatus>('idle');
    let usernameCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let usernameCheckSeq = 0;

    const normalizedUsername = computed(() => username.value.trim());
    const isUsernameFormatValid = computed(() => /^[a-z0-9_-]{3,20}$/.test(normalizedUsername.value));
    const usernameSuggestions = ref<string[]>([]);

    const email = ref('');
    const emailStatus = ref<'idle' | 'checking' | 'available' | 'taken'>('idle');
    let emailCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let emailCheckSeq = 0;
    const turnstileToken = ref('');
    const isEmailValid = computed(() => emailPattern.test(email.value.trim()));
    const canProceedStep1 = computed(() => {
        return isUsernameFormatValid.value
            && usernameStatus.value === 'available'
            && isEmailValid.value
            && emailStatus.value === 'available'
            && !!turnstileToken.value;
    });
    const verificationCode = ref('');
    const password = ref('');
    const confirmPassword = ref('');
    const passwordsMatch = computed(() => password.value === confirmPassword.value);

    const nickname = ref('');
    const pronouns = ref('');
    const language = ref<AppLanguage>(getDefaultSignupLanguage());
    const navLayout = ref<NavLayout>(DEFAULT_NAV_LAYOUT);

    const customAvatarFile = ref<File | null>(null);
    const defaultAvatarPreview = computed(() => {
        return pronouns.value ? getDefaultAvatarUrl(pronouns.value) : '/avatars/other.svg';
    });

    // Resend code countdown
    const resendCooldown = ref(0);
    const isResendEnabled = computed(() => resendCooldown.value === 0);
    let countdownInterval: ReturnType<typeof setInterval> | null = null;

    function startResendCountdown(immediate: boolean) {
        if (countdownInterval) clearInterval(countdownInterval);
        if (immediate) {
            resendCooldown.value = 0;
            return;
        }
        resendCooldown.value = 60;
        countdownInterval = setInterval(() => {
            resendCooldown.value -= 1;
            if (resendCooldown.value <= 0) {
                resendCooldown.value = 0;
                clearInterval(countdownInterval!);
                countdownInterval = null;
            }
        }, 1000);
    }

    // Step order: 1=username+email+captcha, 2=password->signUp, 3=verify->signIn, 4=identity, 5=avatar
    const canProceedCurrent = computed(() => {
        if (step.value === 1) return canProceedStep1.value;
        if (step.value === 2) return password.value.length >= 8 && passwordsMatch.value;
        if (step.value === 3) return verificationCode.value.length === 6;
        if (step.value === 4) return !!nickname.value.trim() && !!pronouns.value;
        return true; // step 5 (avatar) always optional
    });

    async function generateUsernameSuggestions(base: string) {
        const yr = new Date().getFullYear().toString().slice(-2);
        const candidates = [
            `${base}1`, `${base}2`, `${base}${yr}`,
            `${base}_cosplay`, `the_${base}`, `${base}_`,
            `${base}99`, `x_${base}`,
        ].filter(s => /^[a-z0-9_-]{3,20}$/.test(s));

        const results = await Promise.all(candidates.map(async (s) => {
            try {
                const {data} = await client.queries.checkAvailability({username: s});
                return data?.usernameAvailable ? s : null;
            } catch {
                return null;
            }
        }));
        usernameSuggestions.value = results.filter((s): s is string => s !== null).slice(0, 4);
    }

    watch(username, (value) => {
        if (usernameCheckTimer) clearTimeout(usernameCheckTimer);
        usernameCheckSeq += 1;
        usernameSuggestions.value = [];

        if (!value.trim()) {
            usernameStatus.value = 'idle';
            return;
        }

        if (!isUsernameFormatValid.value) {
            usernameStatus.value = 'invalid';
            return;
        }

        usernameStatus.value = 'checking';

        const seq = usernameCheckSeq;
        usernameCheckTimer = setTimeout(async () => {
            try {
                const {data} = await client.queries.checkAvailability({username: normalizedUsername.value});

                if (seq !== usernameCheckSeq) return;
                usernameStatus.value = data?.usernameAvailable ? 'available' : 'taken';
                if (usernameStatus.value === 'taken') generateUsernameSuggestions(normalizedUsername.value);
            } catch {
                if (seq === usernameCheckSeq) {
                    usernameStatus.value = 'idle';
                }
            }
        }, 500);
    });

    watch(email, (value) => {
        if (emailCheckTimer) clearTimeout(emailCheckTimer);
        emailCheckSeq += 1;

        if (!emailPattern.test(value.trim())) {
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
            } catch {
                if (seq === emailCheckSeq) emailStatus.value = 'idle';
            }
        }, 600);
    });

    watch(verificationCode, (value) => {
        const sanitized = value.replace(/\D/g, '').slice(0, 6);
        if (sanitized !== value) {
            verificationCode.value = sanitized;
        }
    });

    /** Step 2: collect real password then call signUp — no temp password ever created */
    async function submitPasswordAndSignupStep() {
        if (!passwordsMatch.value || password.value.length < 8) return;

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
                } catch {
                    // User is confirmed (truly taken) — go back to step 1
                    usernameStatus.value = 'taken';
                    usernameSuggestions.value = [];
                    generateUsernameSuggestions(normalizedUsername.value);
                    error.value = t('auth.signupWizard.usernameTaken');
                    step.value = 1;
                    toast.error(error.value);
                    return;
                }
            } else if (isEmailConflict) {
                error.value = t('auth.signup.emailAlreadyExists');
                step.value = 1;
            } else {
                error.value = err.message || t('auth.signup.errorGeneric');
            }
            toast.error(error.value);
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
                } catch {
                    // autoSignIn unavailable (e.g. page was refreshed after signUp, losing that session)
                    toast.success(t('auth.signup.emailVerified'));
                    await router.push('/login?verified=1');
                    return;
                }
            }

            if (!nickname.value) nickname.value = normalizedUsername.value;
            step.value = 4;
        } catch (err: any) {
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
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
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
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
        } catch {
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
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
            return false;
        } finally {
            loading.value = false;
        }
    }

    async function nextStep() {
        error.value = '';

        if (step.value === 1) {
            step.value = 2;
            return;
        }
        if (step.value === 2) {
            await submitPasswordAndSignupStep();
            return;
        }
        if (step.value === 3) {
            await submitVerificationStep();
            return;
        }
        if (step.value === 4) {
            step.value = 5;
            return;
        }
    }

    onBeforeUnmount(() => {
        if (usernameCheckTimer) clearTimeout(usernameCheckTimer);
        if (emailCheckTimer) clearTimeout(emailCheckTimer);
        if (countdownInterval) clearInterval(countdownInterval);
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
        canProceedCurrent,
        nextStep,
        finishSetup,
        restorePendingSignup,
        resendCode,
    };
}
