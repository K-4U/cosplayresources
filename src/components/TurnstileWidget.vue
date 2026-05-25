<script lang="ts" setup>
import {onBeforeUnmount, onMounted, ref} from 'vue';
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

onMounted(async () => {
  await loadScript();
  widgetId = (window as any).turnstile.render(container.value, {
    sitekey: props.siteKey,
    theme: theme.global.current.value.dark ? 'dark' : 'light',
    callback: (token: string) => emit('token', token),
    'expired-callback': () => emit('expired'),
  });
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
