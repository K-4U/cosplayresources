# post-authentication

- **Called by** Cognito (PostAuthentication trigger) after every successful sign-in.
- **Sending data to** Cognito: sets `custom:lastSeen` on the user and adds them to the default User group.
- **Why:** federated (social) users skip PostConfirmation, so the group is ensured here on every sign-in.
