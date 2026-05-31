import {computed, onBeforeUnmount, ref, watch,} from 'vue';
import {
    autoSignIn,
    confirmSignUp,
    fetchAuthSession,
    getCurrentUser,
    signUp,
    updatePassword,
    updateUserAttributes,
} from 'aws-amplify/auth';
import {uploadData} from 'aws-amplify/storage';
import {useI18n} from 'vue-i18n';
import {useData} from '../../../composables/useData';
import {useSettingsStore} from '../../../stores/settings';
import {useToastStore} from '../../../stores/toast';

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getDefaultAvatarUrl(pronouns: string) {
    if (pronouns === 'he/him') return '/avatars/he-him.svg';
    if (pronouns === 'she/her') return '/avatars/she-her.svg';
    if (pronouns === 'they/them') return '/avatars/they-them.svg';
    return '/avatars/other.svg';
}

function generateTempPassword() {
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const digits = '0123456789';
    const special = '!@#$%^&*';
    const all = upper + lower + digits + special;

    let password = '';
    password += upper[Math.floor(Math.random() * upper.length)];
    password += lower[Math.floor(Math.random() * lower.length)];
    password += digits[Math.floor(Math.random() * digits.length)];
    password += special[Math.floor(Math.random() * special.length)];

    for (let i = 4; i < 20; i += 1) {
        password += all[Math.floor(Math.random() * all.length)];
    }

    return password.split('').sort(() => Math.random() - 0.5).join('');
}

export function useSignupFlow() {
    const {t} = useI18n();
    const toast = useToastStore();
    const client = useData();
    const settings = useSettingsStore();

    const step = ref(1);
    const loading = ref(false);
    const error = ref('');

    const username = ref('');
    const usernameStatus = ref<UsernameStatus>('idle');
    let usernameCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let usernameCheckSeq = 0;

    const normalizedUsername = computed(() => username.value.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''));
    const isUsernameFormatValid = computed(() => /^[a-z0-9_]{3,20}$/.test(normalizedUsername.value));
    const canProceedStep1 = computed(() => isUsernameFormatValid.value && usernameStatus.value === 'available');

    const email = ref('');
    const tempPassword = ref('');
    const turnstileToken = ref('');

    const verificationCode = ref('');

    const password = ref('');
    const confirmPassword = ref('');
    const passwordsMatch = computed(() => password.value === confirmPassword.value);

    const nickname = ref('');
    const pronouns = ref('');
    const language = computed({
        get: () => settings.language,
        set: (value) => {
            settings.language = value;
        },
    });

    const customAvatarFile = ref<File | null>(null);
    const defaultAvatarPreview = computed(() => {
        return pronouns.value ? getDefaultAvatarUrl(pronouns.value) : '/avatars/other.svg';
    });

    const canProceedCurrent = computed(() => {
        if (step.value === 1) return canProceedStep1.value;
        if (step.value === 2) return emailPattern.test(email.value.trim()) && !!turnstileToken.value;
        if (step.value === 3) return verificationCode.value.length === 6;
        if (step.value === 4) return password.value.length >= 8 && passwordsMatch.value;
        if (step.value === 5) return !!language.value;
        if (step.value === 6) return !!nickname.value.trim() && !!pronouns.value;
        return true; // step 7 (avatar) is always optional
    });

    watch(username, (value) => {
        if (usernameCheckTimer) clearTimeout(usernameCheckTimer);
        usernameCheckSeq += 1;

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
                const {data} = await client.models.Profile.list({
                    filter: {username: {eq: normalizedUsername.value}},
                });

                if (seq !== usernameCheckSeq) return;
                usernameStatus.value = data.length > 0 ? 'taken' : 'available';
            } catch {
                if (seq === usernameCheckSeq) {
                    usernameStatus.value = 'idle';
                }
            }
        }, 500);
    });

    watch(verificationCode, (value) => {
        const sanitized = value.replace(/\D/g, '').slice(0, 6);
        if (sanitized !== value) {
            verificationCode.value = sanitized;
        }
    });

    async function submitEmailStep() {
        if (!emailPattern.test(email.value.trim())) return;

        loading.value = true;
        error.value = '';

        try {
            tempPassword.value = generateTempPassword();
            await signUp({
                username: normalizedUsername.value,
                password: tempPassword.value,
                options: {
                    userAttributes: {email: email.value.trim()},
                    autoSignIn: true,
                    clientMetadata: {turnstileToken: turnstileToken.value},
                },
            });
            turnstileToken.value = ''; // clear after use
            step.value = 3;
        } catch (err: any) {
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
        } finally {
            loading.value = false;
        }
    }

    async function submitVerificationStep() {
        loading.value = true;
        error.value = '';

        try {
            await confirmSignUp({
                username: normalizedUsername.value,
                confirmationCode: verificationCode.value,
            });
            await autoSignIn();
            step.value = 4;
        } catch (err: any) {
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
        } finally {
            loading.value = false;
        }
    }

    async function submitPasswordStep() {
        if (!passwordsMatch.value || password.value.length < 8) return;

        loading.value = true;
        error.value = '';

        try {
            await updatePassword({
                oldPassword: tempPassword.value,
                newPassword: password.value,
            });
            tempPassword.value = '';
            await updateUserAttributes({
                userAttributes: {'custom:passwordSetAt': new Date().toISOString()},
            });
            // Prefill cosplay name with their username as a starting point
            if (!nickname.value) nickname.value = normalizedUsername.value;
            step.value = 5;
        } catch (err: any) {
            error.value = err.message || t('auth.signup.errorGeneric');
            toast.error(error.value);
        } finally {
            loading.value = false;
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
                }, {authMode: 'userPool'});
            } else {
                await authClient.models.UserSettings.create({
                    userId,
                    language: language.value,
                }, {authMode: 'userPool'});
            }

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
            await submitEmailStep();
            return;
        }

        if (step.value === 3) {
            await submitVerificationStep();
            return;
        }

        if (step.value === 4) {
            await submitPasswordStep();
            return;
        }

        if (step.value === 5) {
            step.value = 6;
            return;
        }

        if (step.value === 6) {
            step.value = 7;
        }
    }

    onBeforeUnmount(() => {
        if (usernameCheckTimer) clearTimeout(usernameCheckTimer);
    });

    return {
        step,
        loading,
        error,
        username,
        usernameStatus,
        email,
        turnstileToken,
        verificationCode,
        password,
        confirmPassword,
        nickname,
        pronouns,
        language,
        customAvatarFile,
        defaultAvatarPreview,
        canProceedCurrent,
        nextStep,
        finishSetup,
    };
}
