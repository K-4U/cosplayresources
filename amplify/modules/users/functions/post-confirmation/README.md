# post-confirmation

- **Called by** Cognito (PostConfirmation trigger) once a user confirms their email (PostConfirmation_ConfirmSignUp only).
- **Sending data to** Cognito: adds the new user to the default User group.
- **Why:** every native account starts with the permissions of the User group.
