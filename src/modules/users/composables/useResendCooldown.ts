import {computed, onBeforeUnmount, ref} from 'vue';

export function useResendCooldown(cooldownSeconds = 60) {
    const resendCooldown = ref(0);
    const isResendEnabled = computed(() => resendCooldown.value === 0);
    let countdownInterval: ReturnType<typeof setInterval> | null = null;

    function startResendCountdown(immediate: boolean) {
        if (countdownInterval) clearInterval(countdownInterval);
        if (immediate) {
            resendCooldown.value = 0;
            return;
        }
        resendCooldown.value = cooldownSeconds;
        countdownInterval = setInterval(() => {
            resendCooldown.value -= 1;
            if (resendCooldown.value <= 0) {
                resendCooldown.value = 0;
                clearInterval(countdownInterval!);
                countdownInterval = null;
            }
        }, 1000);
    }

    onBeforeUnmount(() => {
        if (countdownInterval) clearInterval(countdownInterval);
    });

    return {
        resendCooldown,
        isResendEnabled,
        startResendCountdown,
    };
}
