package nl.cosplayresources.backend.account;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.backend.email.EmailBuilder;
import nl.cosplayresources.backend.telemetry.Telemetry;
import software.amazon.awssdk.awscore.exception.AwsServiceException;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.Body;
import software.amazon.awssdk.services.sesv2.model.Content;
import software.amazon.awssdk.services.sesv2.model.Message;

/** Ported from {@code set-initial-password} and {@code notify-password-changed}. */
public final class PasswordService {
    static final String FROM_ADDRESS = "CosplayResources <no-reply@cosplayresources.nl>";
    static final String SUPPORT_EMAIL = "support@cosplayresources.nl";

    public record SetInitialPasswordResult(boolean success, String reason) {
    }

    private final CognitoIdentityProviderClient cognito;
    private final SesV2Client ses;
    private final String userPoolId;
    private final String appBaseUrl;
    private final Clock clock;

    public PasswordService(CognitoIdentityProviderClient cognito, SesV2Client ses, String userPoolId,
            String appBaseUrl, Clock clock) {
        this.cognito = cognito;
        this.ses = ses;
        this.userPoolId = userPoolId;
        this.appBaseUrl = appBaseUrl;
        this.clock = clock;
    }

    /** Lets a federated-only account set its first password. Refuses when one was already set. */
    public SetInitialPasswordResult setInitialPassword(String username, String newPassword) {
        if (username == null) return new SetInitialPasswordResult(false, "error");
        if (newPassword == null || newPassword.isBlank()) return new SetInitialPasswordResult(false, "missing_password");
        try {
            List<AttributeType> attributes = cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username))
                    .userAttributes();
            if (CognitoAttributes.hasPasswordSet(attributes)) {
                return new SetInitialPasswordResult(false, "already_has_password");
            }
            cognito.adminSetUserPassword(b -> b.userPoolId(userPoolId).username(username)
                    .password(newPassword).permanent(true));
            cognito.adminUpdateUserAttributes(b -> b.userPoolId(userPoolId).username(username)
                    .userAttributes(AttributeType.builder().name(CognitoAttributes.PASSWORD_SET_AT)
                            .value(Instant.now(clock).toString()).build()));
            return new SetInitialPasswordResult(true, null);
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "set-initial-password"));
            // Same value the Node handler returned: the AWS error name, e.g. InvalidPasswordException.
            String reason = e instanceof AwsServiceException ase && ase.awsErrorDetails() != null
                    ? ase.awsErrorDetails().errorCode() : "error";
            return new SetInitialPasswordResult(false, reason == null ? "error" : reason);
        }
    }

    /** Sends the "your password was changed/set" security notice. Never throws. */
    public boolean notifyPasswordChanged(String username, String context) {
        if (username == null) {
            Telemetry.reportError(new IllegalStateException("No username in identity, skipping notification"),
                    Map.of("handler", "notify-password-changed"));
            return false;
        }
        String email;
        try {
            email = CognitoAttributes.value(
                    cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username)).userAttributes(), "email");
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "notify-password-changed", "stage", "resolveUserEmail"));
            return false;
        }
        if (email == null || email.isEmpty()) {
            Telemetry.reportError(new IllegalStateException("No email found for user"),
                    Map.of("handler", "notify-password-changed", "username", username));
            return false;
        }

        String label = "set".equals(context) ? "set" : "changed";
        String subject = "Your CosplayResources password was changed";
        String html = EmailBuilder.build(subject, "Important security notice about your account", """
                <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Your password was %1$s</p>
                <p style="margin:0 0 16px;">Your CosplayResources password was just %1$s. If you made this change, no action is needed.</p>
                <p style="margin:0 0 16px;"><strong>If this wasn't you:</strong></p>
                <ul style="margin:0 0 16px;padding-left:20px;">
                  <li style="margin-bottom:8px;">If you're able to sign in, change your password immediately.</li>
                  <li style="margin-bottom:8px;">If you're locked out or unsure, contact <a href="mailto:%2$s" style="color:#B5502F;">%2$s</a> immediately.</li>
                </ul>
                """.formatted(label, SUPPORT_EMAIL),
                List.of(new EmailBuilder.Button("Contact support", "mailto:" + SUPPORT_EMAIL, true),
                        new EmailBuilder.Button("Reset my password", appBaseUrl + "/forgot-password", false)));
        try {
            ses.sendEmail(b -> b.fromEmailAddress(FROM_ADDRESS)
                    .destination(d -> d.toAddresses(email))
                    .content(c -> c.simple(Message.builder()
                            .subject(Content.builder().data(subject).charset("UTF-8").build())
                            .body(Body.builder().html(Content.builder().data(html).charset("UTF-8").build()).build())
                            .build())));
            return true;
        } catch (RuntimeException e) {
            Telemetry.reportError(e, Map.of("handler", "notify-password-changed", "stage", "sendEmail"));
            return false;
        }
    }
}
