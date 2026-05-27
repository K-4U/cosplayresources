<script lang="ts" setup>
import {onBeforeUnmount, onMounted, ref, watch} from 'vue';
import {useTheme} from 'vuetify';

const props = defineProps<{
  siteKey: string;
}>();

const emit = defineEmits<{
  token: [value: string];
  expired: [];
}>();

const theme = useTheme();
const container = ref<HTMLDivElement>();
let widgetId: string | undefined;

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).turnstile) {
      resolve();
      return;
    }
    if (document.querySelector('script[data-cf-turnstile-initialized]')) {
      const poll = setInterval(() => {
        if ((window as any).turnstile) {
          clearInterval(poll);
          resolve();
        }
      }, 50);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.setAttribute('data-cf-turnstile-initialized', '');
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Turnstile'));
    document.head.appendChild(script);
  });
}

function renderWidget() {
  if (!container.value || !(window as any).turnstile) return;
  if (widgetId !== undefined) {
    (window as any).turnstile.remove(widgetId);
    // Any previously issued token is now invalid
    emit('expired');
  }
  widgetId = (window as any).turnstile.render(container.value, {
    sitekey: props.siteKey,
    theme: theme.global.current.value.dark ? 'dark' : 'light',
    appearance: 'interaction-only',
    callback: (token: string) => emit('token', token),
    'expired-callback': () => emit('expired'),
  });
}

onMounted(async () => {
  await loadScript();
  renderWidget();
});

// Re-render with the correct theme whenever the user switches dark/light mode
watch(() => theme.global.current.value.dark, () => {
  if (widgetId !== undefined) renderWidget();
});

onBeforeUnmount(() => {
  if (widgetId !== undefined) {
    (window as any).turnstile?.remove(widgetId);
  }
});
</script>

<template>
  <div class="d-flex justify-center">
    <div ref="container"/>
  </div>
</template>
