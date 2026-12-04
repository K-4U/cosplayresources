import {computed, ref} from 'vue';
import {captureHandledError} from '@/plugins/sentry';
import {toTypedSchema} from '@vee-validate/zod';
import {updatePassword} from 'aws-amplify/auth';
import {useForm} from 'vee-validate';
import {useI18n} from 'vue-i18n';
import {z} from 'zod';
import {useData} from '@/composables/useData';
import {
    createExistingPasswordSchema,
    passwordFields,
    validateFields,
    withMatchingPasswords,
} from '@/modules/users/constants/authValidation';
import {validateOnceFlagged} from '@/utils/formValidation';
import {useAuth} from '@/modules/users/composables/useAuth';
import {useToastStore} from '@/stores/toast';

const SET_FIELDS = ['password', 'confirmPassword'] as const;
const CHANGE_FIELDS = ['currentPassword', ...SET_FIELDS] as const;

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

    const loading = ref(false);
    const error = ref('');

    const mode = computed<'change' | 'set'>(() => hasPassword.value ? 'change' : 'set');

    const schema = withMatchingPasswords(z.object({
        currentPassword: createExistingPasswordSchema(t),
        ...passwordFields(t),
    }), t);

    const {defineField, errors, validateField, setFieldError, resetForm} = useForm<z.infer<typeof schema>>({
        validationSchema: toTypedSchema(schema),
        initialValues: {currentPassword: '', password: '', confirmPassword: ''},
    });
    const [currentPassword] = defineField('currentPassword', validateOnceFlagged);
    const [password] = defineField('password', validateOnceFlagged);
    const [confirmPassword] = defineField('confirmPassword', validateOnceFlagged);

    async function submit() {
        // Setting a first password has no current password to ask for.
        const fields = mode.value === 'change' ? CHANGE_FIELDS : SET_FIELDS;
        if (!await validateFields(validateField, fields)) return false;

        loading.value = true;
        error.value = '';

        try {
            if (mode.value === 'change') {
                await updatePassword({
                    oldPassword: currentPassword.value,
                    newPassword: password.value,
                });
            } else {
                const {data} = await client.mutations.setInitialPassword(
                    {newPassword: password.value},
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

            resetForm();
            toast.success(t('preferences.password.successMessage'));
            return true;
        } catch (err: any) {
            captureHandledError(err, {context: 'useChangePassword.updatePassword'});
            if (mode.value === 'change' && isWrongCurrentPasswordError(err)) {
                setFieldError('currentPassword', t('preferences.password.errorWrongCurrent'));
                toast.error(t('preferences.password.errorWrongCurrent'));
            } else {
                error.value = t('preferences.password.errorGeneric');
                toast.error(error.value);
            }
            return false;
        } finally {
            loading.value = false;
        }
    }

    return {
        mode,
        authLoading,
        currentPassword,
        password,
        confirmPassword,
        errors,
        loading,
        error,
        submit,
    };
}
