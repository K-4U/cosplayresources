import {computed, ref} from 'vue';
import {captureHandledError} from '@/plugins/sentry';
import {updatePassword} from 'aws-amplify/auth';
import {useI18n} from 'vue-i18n';
import {useData} from '@/composables/useData';
import {useAuth} from '@/modules/users/composables/useAuth';
import {useToastStore} from '@/stores/toast';

type ErrorField = 'currentPassword' | null;

function isWrongCurrentPasswordError(error: unknown) {
    return typeof error === 'object'
        && error !== null
        && 'name' in error
        && typeof error.name === 'string'
        && error.name === 'NotAuthorizedException';
}

export function useChangePassword() {
    const {t} = useI18n();
    const toast = useToastStore();
    const client = useData({authMode: 'userPool'});
    const {hasPassword, loading: authLoading, checkStatus} = useAuth();

    const currentPassword = ref('');
    const newPassword = ref('');
    const confirmNewPassword = ref('');
    const loading = ref(false);
    const error = ref('');
    const errorField = ref<ErrorField>(null);

    const mode = computed<'change' | 'set'>(() => hasPassword.value ? 'change' : 'set');
    const passwordsMatch = computed(() => newPassword.value === confirmNewPassword.value);
    const canSubmit = computed(() => {
        return newPassword.value.length >= 8
            && passwordsMatch.value
            && (mode.value === 'set' || currentPassword.value.length > 0);
    });

    async function submit() {
        if (!canSubmit.value) return false;

        loading.value = true;
        error.value = '';
        errorField.value = null;

        try {
            if (mode.value === 'change') {
                await updatePassword({
                    oldPassword: currentPassword.value,
                    newPassword: newPassword.value,
                });
            } else {
                const {data} = await client.mutations.setInitialPassword(
                    {newPassword: newPassword.value},
                    {authMode: 'userPool'},
                );

                if (!data?.success) {
                    error.value = data?.reason || t('preferences.password.errorGeneric');
                    toast.error(error.value);
                    return false;
                }
            }

            void client.mutations.notifyPasswordChanged(
                {context: mode.value === 'change' ? 'change' : 'set'},
                {authMode: 'userPool'},
            ).catch(err => {
                captureHandledError(err, {context: 'useChangePassword.notify'});
                console.error('[change-password] notifyPasswordChanged failed', err);
            });

            if (mode.value === 'set') {
                void checkStatus({background: true});
            }

            currentPassword.value = '';
            newPassword.value = '';
            confirmNewPassword.value = '';
            toast.success(t('preferences.password.successMessage'));
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useChangePassword.updatePassword'});
            if (mode.value === 'change' && isWrongCurrentPasswordError(err)) {
                errorField.value = 'currentPassword';
                error.value = t('preferences.password.errorWrongCurrent');
            } else {
                error.value = t('preferences.password.errorGeneric');
            }

            toast.error(error.value);
            return false;
        } finally {
            loading.value = false;
        }
    }

    return {
        mode,
        authLoading,
        currentPassword,
        newPassword,
        confirmNewPassword,
        passwordsMatch,
        canSubmit,
        loading,
        error,
        errorField,
        submit,
    };
}
