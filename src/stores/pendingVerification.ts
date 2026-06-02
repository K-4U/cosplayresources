import {defineStore} from 'pinia';
import {ref} from 'vue';

/**
 * Short-lived in-memory store for handing credentials from the login page to the
 * signup wizard when a UserNotConfirmedException is thrown.
 * NOT persisted — intentionally cleared on page reload.
 */
export const usePendingVerificationStore = defineStore('pendingVerification', () => {
    const username = ref('');
    const password = ref('');

    function set(u: string, p: string) {
        username.value = u;
        password.value = p;
    }

    function clear() {
        username.value = '';
        password.value = '';
    }

    return {username, password, set, clear};
});
