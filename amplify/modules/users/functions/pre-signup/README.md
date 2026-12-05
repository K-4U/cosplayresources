# pre-signup

- **Called by** Cognito (PreSignUp trigger) before a sign-up is created.
- **Sending data to** Cloudflare Turnstile (siteverify) to check the CAPTCHA token; the secret key is read from SSM (/`turnstile/*`).
- Native sign-ups must pass the CAPTCHA; social sign-ups pass untouched and are linked later by `link-federated-account`.
