# check-availability

- **Called by** the frontend through the `checkAvailability` query (public API key), from the sign-up form.
- **Sending data to** Cognito (AdminGetUser, ListUsers): only reads, and answers whether a username and an email are still free.
- **Why:** the sign-up form can tell the person before they submit.
