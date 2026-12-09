<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue';
import {useI18n} from 'vue-i18n';
import {captureHandledError} from '@/plugins/sentry';
import {PASSWORD_MIN_LENGTH} from '@/modules/users/constants/authValidation';

withDefaults(defineProps<{
  hideHeader?: boolean;
  passwordErrorMessages?: string;
  confirmPasswordErrorMessages?: string;
}>(), {
  hideHeader: false,
});

const password = defineModel<string>('password', {required: true});
const confirmPassword = defineModel<string>('confirmPassword', {required: true});

const {t} = useI18n();
const showPassword = ref(false);
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());

// --- Password requirements ---
const requirements = computed(() => [
  {
    label: t('auth.signup.req.length'),
    met: password.value.length >= PASSWORD_MIN_LENGTH,
  },
  {
    label: t('auth.signup.req.upper'),
    met: /[A-Z]/.test(password.value),
  },
  {
    label: t('auth.signup.req.lower'),
    met: /[a-z]/.test(password.value),
  },
  {
    label: t('auth.signup.req.number'),
    met: /[0-9]/.test(password.value),
  },
  {
    label: t('auth.signup.req.special'),
    met: /[^A-Za-z0-9]/.test(password.value),
  },
]);

const metCount = computed(() => requirements.value.filter(r => r.met).length);

// Strength: 0–5 (one point per met requirement, capped)
const strength = computed(() => {
  if (!password.value) return 0;
  return metCount.value;
});

const strengthPercent = computed(() => (strength.value / 5) * 100);

const strengthColor = computed(() => {
  if (strength.value <= 1) return 'error';
  if (strength.value === 2) return 'warning';
  if (strength.value === 3) return 'yellow-darken-2';
  return 'success';
});

// Quirky messages — checked in order, first match wins
const strengthMessage = computed(() => {
  if (!password.value) return '';
  if (password.value.length >= 28) return t('auth.signup.strengthEpic');
  if (strength.value === 5) return t('auth.signup.strength5');
  if (strength.value === 4) return t('auth.signup.strength4');
  if (strength.value === 3) return t('auth.signup.strength3');
  if (strength.value === 2) return t('auth.signup.strength2');
  return t('auth.signup.strength1');
});

// --- Have I Been Pwned check (k-anonymity: only first 5 chars of SHA-1 sent) ---
const pwnedCount = ref<number | null>(null); // null=unchecked, 0=clean, >0=breach count
const pwnedChecking = ref(false);
let pwnedTimer: ReturnType<typeof setTimeout> | null = null;

async function sha1Hex(str: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
}

async function checkPwned(candidate: string) {
  if (candidate.length < PASSWORD_MIN_LENGTH) {
    pwnedCount.value = null;
    return;
  }
  pwnedChecking.value = true;
  try {
    const hash = await sha1Hex(candidate);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
    if (!res.ok) return;
    const text = await res.text();
    const match = text.split('\n').find(line => line.split(':')[0].trim() === suffix);
    pwnedCount.value = match ? parseInt(match.split(':')[1].trim(), 10) : 0;
  } catch (err) {
    captureHandledError(err, { context: 'Step4Password.pwnedCheck' })
    // API unreachable — fail silently, don't block the user
    pwnedCount.value = null;
  } finally {
    pwnedChecking.value = false;
  }
}

watch(password, (val) => {
  pwnedCount.value = null;
  if (pwnedTimer) clearTimeout(pwnedTimer);
  if (!val || val.length < PASSWORD_MIN_LENGTH) return;
  pwnedTimer = setTimeout(() => checkPwned(val), 800);
});
</script>

<template>
  <div>
    <div v-if="!hideHeader" class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi:lock-outline" size="56"/>
      <div class="text-2xl font-heading font-bold">{{ t('auth.signup.step4Title') }}</div>
      <div class="text-sm text-medium-emphasis mt-1">{{ t('auth.signup.step4Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :append-inner-icon="showPassword ? 'mdi:eye-off' : 'mdi:eye'"
        :error-messages="passwordErrorMessages"
        :label="t('auth.signup.password.label')"
        :model-value="password"
        :type="showPassword ? 'text' : 'password'"
        class="mb-2"
        prepend-inner-icon="mdi:lock-outline"
        rounded="xl"
        variant="outlined"
        @click:append-inner="showPassword = !showPassword"
        @update:model-value="password = String($event ?? '')"
    />

    <!-- Strength bar + requirements + breach check -->
    <div v-if="password" class="mb-4 px-1">
      <v-progress-linear
          :color="strengthColor"
          :model-value="strengthPercent"
          class="mb-2"
          height="6"
          rounded
      />
      <div class="flex items-start justify-between gap-4">
        <!-- Requirements list -->
        <div class="flex flex-col gap-1">
          <div
              v-for="req in requirements"
              :key="req.label"
              :class="req.met ? 'text-success' : 'text-medium-emphasis'"
              class="flex items-center gap-1 text-xs"
          >
            <v-icon
                :color="req.met ? 'success' : undefined"
                :icon="req.met ? 'mdi:check-circle' : 'mdi:circle-outline'"
                size="14"
            />
            {{ req.label }}
          </div>
        </div>

        <!-- Quirky strength message -->
        <div
            :class="`text-${strengthColor}`"
            class="text-xs text-right font-medium shrink-0"
            style="max-width: 160px;"
        >
          {{ strengthMessage }}
        </div>
      </div>

      <!-- HIBP breach status -->
      <div class="flex items-center gap-1 mt-2 text-xs">
        <template v-if="pwnedChecking">
          <v-progress-circular class="mr-1" color="primary" indeterminate size="12" width="2"/>
          <span class="text-medium-emphasis">{{ t('auth.signup.pwned.checking') }}</span>
        </template>
        <template v-else-if="pwnedCount === null">
          <v-icon class="text-medium-emphasis" icon="mdi:shield-search" size="14"/>
          <span class="text-medium-emphasis">{{ t('auth.signup.pwned.pending') }}</span>
        </template>
        <template v-else-if="pwnedCount === 0">
          <v-icon color="success" icon="mdi:shield-check" size="14"/>
          <span class="text-success">{{ t('auth.signup.pwned.clean') }}</span>
        </template>
        <template v-else>
          <v-icon color="error" icon="mdi:shield-alert" size="14"/>
          <span class="text-error font-bold">
            {{ t('auth.signup.pwned.found', {count: pwnedCount.toLocaleString()}) }}
          </span>
        </template>
      </div>
    </div>

    <v-text-field
        :error-messages="confirmPasswordErrorMessages"
        :label="t('auth.signup.confirmPasswordLabel')"
        :model-value="confirmPassword"
        :type="showPassword ? 'text' : 'password'"
        prepend-inner-icon="mdi:lock-check-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="confirmPassword = String($event ?? '')"
    />
  </div>
</template>
