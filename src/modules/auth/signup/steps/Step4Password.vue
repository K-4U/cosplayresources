<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue';
import {useI18n} from 'vue-i18n';

const props = defineProps<{
  password: string;
  confirmPassword: string;
}>();

const emit = defineEmits<{
  'update:password': [value: string];
  'update:confirmPassword': [value: string];
}>();

const {t} = useI18n();
const showPassword = ref(false);
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());
const passwordsMatch = computed(() => props.password === props.confirmPassword);

// --- Password requirements ---
const requirements = computed(() => [
  {
    label: t('auth.signup.reqLength'),
    met: props.password.length >= 8,
  },
  {
    label: t('auth.signup.reqUpper'),
    met: /[A-Z]/.test(props.password),
  },
  {
    label: t('auth.signup.reqLower'),
    met: /[a-z]/.test(props.password),
  },
  {
    label: t('auth.signup.reqNumber'),
    met: /[0-9]/.test(props.password),
  },
  {
    label: t('auth.signup.reqSpecial'),
    met: /[^A-Za-z0-9]/.test(props.password),
  },
]);

const metCount = computed(() => requirements.value.filter(r => r.met).length);

// Strength: 0–5 (one point per met requirement, capped)
const strength = computed(() => {
  if (!props.password) return 0;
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
  if (!props.password) return '';
  if (props.password.length >= 28) return t('auth.signup.strengthEpic');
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

async function checkPwned(password: string) {
  if (password.length < 8) {
    pwnedCount.value = null;
    return;
  }
  pwnedChecking.value = true;
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
    if (!res.ok) return;
    const text = await res.text();
    const match = text.split('\n').find(line => line.split(':')[0].trim() === suffix);
    pwnedCount.value = match ? parseInt(match.split(':')[1].trim(), 10) : 0;
  } catch {
    // API unreachable — fail silently, don't block the user
    pwnedCount.value = null;
  } finally {
    pwnedChecking.value = false;
  }
}

watch(() => props.password, (val) => {
  pwnedCount.value = null;
  if (pwnedTimer) clearTimeout(pwnedTimer);
  if (!val || val.length < 8) return;
  pwnedTimer = setTimeout(() => checkPwned(val), 800);
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi-lock-outline" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step4Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{ t('auth.signup.step4Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
        :label="t('auth.signup.passwordLabel')"
        :model-value="password"
        :type="showPassword ? 'text' : 'password'"
        class="mb-2"
        prepend-inner-icon="mdi-lock-outline"
        rounded="xl"
        variant="outlined"
        @click:append-inner="showPassword = !showPassword"
        @update:model-value="emit('update:password', String($event ?? ''))"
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
      <div class="d-flex align-start justify-space-between ga-4">
        <!-- Requirements list -->
        <div class="d-flex flex-column ga-1">
          <div
              v-for="req in requirements"
              :key="req.label"
              :class="req.met ? 'text-success' : 'text-medium-emphasis'"
              class="d-flex align-center ga-1 text-caption"
          >
            <v-icon
                :color="req.met ? 'success' : undefined"
                :icon="req.met ? 'mdi-check-circle' : 'mdi-circle-outline'"
                size="14"
            />
            {{ req.label }}
          </div>
        </div>

        <!-- Quirky strength message -->
        <div
            :class="`text-${strengthColor}`"
            class="text-caption text-right font-weight-medium flex-shrink-0"
            style="max-width: 160px;"
        >
          {{ strengthMessage }}
        </div>
      </div>

      <!-- HIBP breach status -->
      <div class="d-flex align-center ga-1 mt-2 text-caption">
        <template v-if="pwnedChecking">
          <v-progress-circular class="mr-1" color="primary" indeterminate size="12" width="2"/>
          <span class="text-medium-emphasis">{{ t('auth.signup.pwnedChecking') }}</span>
        </template>
        <template v-else-if="pwnedCount === null">
          <v-icon class="text-medium-emphasis" icon="mdi-shield-search" size="14"/>
          <span class="text-medium-emphasis">{{ t('auth.signup.pwnedPending') }}</span>
        </template>
        <template v-else-if="pwnedCount === 0">
          <v-icon color="success" icon="mdi-shield-check" size="14"/>
          <span class="text-success">{{ t('auth.signup.pwnedClean') }}</span>
        </template>
        <template v-else>
          <v-icon color="error" icon="mdi-shield-alert" size="14"/>
          <span class="text-error font-weight-bold">
            {{ t('auth.signup.pwnedFound', {count: pwnedCount.toLocaleString()}) }}
          </span>
        </template>
      </div>
    </div>

    <v-text-field
        :error="!!confirmPassword && !passwordsMatch"
        :hint="!!confirmPassword && !passwordsMatch ? t('auth.signup.passwordMismatch') : ''"
        :label="t('auth.signup.confirmPasswordLabel')"
        :model-value="confirmPassword"
        :type="showPassword ? 'text' : 'password'"
        persistent-hint
        prepend-inner-icon="mdi-lock-check-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:confirmPassword', String($event ?? ''))"
    />
  </div>
</template>

import {useI18n} from 'vue-i18n';

const props = defineProps<{
password: string;
confirmPassword: string;
}>();

const emit = defineEmits<{
'update:password': [value: string];
'update:confirmPassword': [value: string];
}>();

const {t} = useI18n();
const showPassword = ref(false);
const fieldRef = ref();
onMounted(() => fieldRef.value?.focus());
const passwordsMatch = computed(() => props.password === props.confirmPassword);

// --- Password requirements ---
const requirements = computed(() => [
{
label: t('auth.signup.reqLength'),
met: props.password.length >= 8,
},
{
label: t('auth.signup.reqUpper'),
met: /[A-Z]/.test(props.password),
},
{
label: t('auth.signup.reqLower'),
met: /[a-z]/.test(props.password),
},
{
label: t('auth.signup.reqNumber'),
met: /[0-9]/.test(props.password),
},
{
label: t('auth.signup.reqSpecial'),
met: /[^A-Za-z0-9]/.test(props.password),
},
]);

const metCount = computed(() => requirements.value.filter(r => r.met).length);

// Strength: 0–5 (one point per met requirement, capped)
const strength = computed(() => {
if (!props.password) return 0;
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
if (!props.password) return '';
if (props.password.length >= 28) return t('auth.signup.strengthEpic');
if (strength.value === 5) return t('auth.signup.strength5');
if (strength.value === 4) return t('auth.signup.strength4');
if (strength.value === 3) return t('auth.signup.strength3');
if (strength.value === 2) return t('auth.signup.strength2');
return t('auth.signup.strength1');
});
</script>

<template>
  <div>
    <div class="mb-6 text-center">
      <v-icon class="mb-4" color="primary" icon="mdi-lock-outline" size="56"/>
      <div class="text-h5 font-weight-bold">{{ t('auth.signup.step4Title') }}</div>
      <div class="text-body-2 text-medium-emphasis mt-1">{{ t('auth.signup.step4Subtitle') }}</div>
    </div>

    <v-text-field
        ref="fieldRef"
        :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
        :label="t('auth.signup.passwordLabel')"
        :model-value="password"
        :type="showPassword ? 'text' : 'password'"
        class="mb-2"
        prepend-inner-icon="mdi-lock-outline"
        rounded="xl"
        variant="outlined"
        @click:append-inner="showPassword = !showPassword"
        @update:model-value="emit('update:password', String($event ?? ''))"
    />

    <!-- Strength bar + message -->
    <div v-if="password" class="mb-4 px-1">
      <v-progress-linear
          :color="strengthColor"
          :model-value="strengthPercent"
          class="mb-2"
          height="6"
          rounded
      />
      <div class="d-flex align-start justify-space-between ga-4">
        <!-- Requirements list -->
        <div class="d-flex flex-column ga-1">
          <div
              v-for="req in requirements"
              :key="req.label"
              :class="req.met ? 'text-success' : 'text-medium-emphasis'"
              class="d-flex align-center ga-1 text-caption"
          >
            <v-icon
                :color="req.met ? 'success' : undefined"
                :icon="req.met ? 'mdi-check-circle' : 'mdi-circle-outline'"
                size="14"
            />
            {{ req.label }}
          </div>
        </div>

        <!-- Quirky strength message -->
        <div
            :class="`text-${strengthColor}`"
            class="text-caption text-right font-weight-medium flex-shrink-0"
            style="max-width: 160px;"
        >
          {{ strengthMessage }}
        </div>
      </div>
    </div>

    <v-text-field
        :error="!!confirmPassword && !passwordsMatch"
        :hint="!!confirmPassword && !passwordsMatch ? t('auth.signup.passwordMismatch') : ''"
        :label="t('auth.signup.confirmPasswordLabel')"
        :model-value="confirmPassword"
        :type="showPassword ? 'text' : 'password'"
        persistent-hint
        prepend-inner-icon="mdi-lock-check-outline"
        rounded="xl"
        variant="outlined"
        @update:model-value="emit('update:confirmPassword', String($event ?? ''))"
    />
  </div>
</template>

