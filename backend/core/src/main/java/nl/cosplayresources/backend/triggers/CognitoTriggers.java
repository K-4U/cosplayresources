package nl.cosplayresources.backend.triggers;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import nl.cosplayresources.backend.account.LinkTokens;
import nl.cosplayresources.backend.email.EmailBuilder;
import nl.cosplayresources.backend.telemetry.Telemetry;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;

/**
 * Logic of the seven Cognito user pool triggers, ported from {@code amplify/auth/<trigger>/handler.ts}.
 *
 * <p>Events are handled as generic JSON maps and returned as received with only {@code response} changed.
 * Cognito requires the event to be echoed back, and a map round-trips fields that typed event classes may not
 * know about.
 */
public final class CognitoTriggers {
    private static final Logger LOG = Logger.getLogger(CognitoTriggers.class.getName());
    static final String DEFAULT_GROUP = "User";

    private final CognitoIdentityProviderClient cognito;
    private final TurnstileVerifier turnstile;
    private final String appBaseUrl;
    private final Clock clock;

    public CognitoTriggers(CognitoIdentityProviderClient cognito, TurnstileVerifier turnstile, String appBaseUrl,
            Clock clock) {
        this.cognito = cognito;
        this.turnstile = turnstile;
        this.appBaseUrl = appBaseUrl;
        this.clock = clock;
    }

    /** Native sign-ups must pass Turnstile; social sign-ups carry no client metadata and pass through. */
    public Map<String, Object> preSignUp(Map<String, Object> event) {
        if ("PreSignUp_SignUp".equals(event.get("triggerSource"))) {
            Object token = child(child(event, "request"), "clientMetadata").get("turnstileToken");
            turnstile.verify(token instanceof String s ? s : null);
        }
        return event;
    }

    /** Adds a freshly confirmed user to the default group. Failures are logged, never thrown. */
    public Map<String, Object> postConfirmation(Map<String, Object> event) {
        if (!"PostConfirmation_ConfirmSignUp".equals(event.get("triggerSource"))) return event;
        ensureDefaultGroup(event, "post-confirmation");
        return event;
    }

    /**
     * Stamps {@code custom:lastSeen} and makes sure the user is in the default group (federated users never go
     * through post-confirmation). Failures are logged, never thrown, so sign-in is not blocked.
     */
    public Map<String, Object> postAuthentication(Map<String, Object> event) {
        String pool = (String) event.get("userPoolId");
        String username = (String) event.get("userName");
        try {
            cognito.adminUpdateUserAttributes(b -> b.userPoolId(pool).username(username).userAttributes(
                    AttributeType.builder().name("custom:lastSeen").value(Instant.now(clock).toString()).build()));
        } catch (RuntimeException e) {
            Telemetry.capture(e, "post-authentication.updateLastSeen");
            LOG.log(Level.SEVERE, "Error updating lastSeen", e);
        }
        ensureDefaultGroup(event, "post-authentication");
        return event;
    }

    private void ensureDefaultGroup(Map<String, Object> event, String handler) {
        try {
            cognito.adminAddUserToGroup(b -> b.userPoolId((String) event.get("userPoolId"))
                    .username((String) event.get("userName")).groupName(DEFAULT_GROUP));
        } catch (RuntimeException e) {
            Telemetry.capture(e, handler + ".ensureUserGroup");
            LOG.log(Level.SEVERE, "Error adding user to User group", e);
        }
    }

    /**
     * Single-shot custom challenge used only for the silent re-auth after account linking: first call issues the
     * challenge, one correct answer issues tokens, anything else fails the sign-in.
     */
    public Map<String, Object> defineAuthChallenge(Map<String, Object> event) {
        Map<String, Object> response = response(event);
        Object rawSession = child(event, "request").get("session");
        List<?> session = rawSession instanceof List<?> l ? l : List.of();
        if (session.isEmpty()) {
            response.put("challengeName", "CUSTOM_CHALLENGE");
            response.put("issueTokens", false);
            response.put("failAuthentication", false);
            return event;
        }
        Object last = session.get(session.size() - 1);
        boolean passed = last instanceof Map<?, ?> m && "CUSTOM_CHALLENGE".equals(m.get("challengeName"))
                && Boolean.TRUE.equals(m.get("challengeResult"));
        response.put("issueTokens", passed);
        response.put("failAuthentication", !passed);
        return event;
    }

    /** No secret goes to the client; Cognito only needs a non-empty public parameter map. */
    public Map<String, Object> createAuthChallenge(Map<String, Object> event) {
        Map<String, Object> response = response(event);
        response.put("publicChallengeParameters", Map.of("prompt", "link-token"));
        response.put("privateChallengeParameters", Map.of());
        response.put("challengeMetadata", "LINK_TOKEN_CHALLENGE");
        return event;
    }

    /**
     * Accepts only the one-time token stored on this user, read fresh from Cognito, unexpired, and clears it before
     * answering so it cannot be replayed. Any failure leaves {@code answerCorrect=false}.
     */
    public Map<String, Object> verifyAuthChallengeResponse(Map<String, Object> event) {
        Map<String, Object> response = response(event);
        response.put("answerCorrect", false);
        Object answer = child(event, "request").get("challengeAnswer");
        if (!(answer instanceof String candidate) || candidate.isEmpty()) return event;

        LinkTokens tokens = new LinkTokens(cognito, (String) event.get("userPoolId"), clock);
        String username = (String) event.get("userName");
        try {
            if (!tokens.matches(username, candidate)) return event;
        } catch (RuntimeException e) {
            Telemetry.capture(e, "verify-auth-challenge-response.AdminGetUser");
            LOG.log(Level.SEVERE, "AdminGetUser failed", e);
            return event;
        }
        try {
            tokens.clear(username);
        } catch (RuntimeException e) {
            Telemetry.capture(e, "verify-auth-challenge-response.AdminUpdateUserAttributes");
            LOG.log(Level.SEVERE, "failed to clear one-time token", e);
            return event;
        }
        response.put("answerCorrect", true);
        return event;
    }

    /** Branded emails for sign-up, forgot-password and admin invites; other sources keep Cognito's default. */
    public Map<String, Object> customMessage(Map<String, Object> event) {
        Map<String, Object> request = child(event, "request");
        Map<String, Object> response = response(event);
        String code = request.get("codeParameter") instanceof String s ? s : "";
        String username = request.get("usernameParameter") instanceof String s ? s : "";
        String source = String.valueOf(event.get("triggerSource"));

        switch (source) {
            case "CustomMessage_SignUp", "CustomMessage_ResendCode" -> {
                String subject = "Confirm your CosplayResources account";
                response.put("emailSubject", subject);
                response.put("emailMessage", EmailBuilder.build(subject, "Your verification code is waiting", """
                        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Verify your email address</p>
                        <p style="margin:0 0 16px;">Welcome to CosplayResources! To finish setting up your account, we just need you to verify your email address with the following code:</p>
                        """ + EmailBuilder.renderCode(code) + """
                        <p style="margin:16px 0 0;font-size:13px;color:#6B6B6B;">This code expires in 24 hours. If you did not create an account, you can safely ignore this email.</p>
                        """, List.of()));
            }
            case "CustomMessage_ForgotPassword" -> {
                Object rawEmail = child(request, "userAttributes").get("email");
                String email = rawEmail instanceof String s ? s.trim() : "";
                String emailQuery = email.isEmpty() ? ""
                        : "&email=" + URLEncoder.encode(email, StandardCharsets.UTF_8).replace("+", "%20");
                // The code placeholder stays raw so Cognito can substitute it.
                String confirmUrl = appBaseUrl + "/forgot-password?mode=confirm&code=" + code + emailQuery;
                String subject = "Reset your CosplayResources password";
                response.put("emailSubject", subject);
                response.put("emailMessage", EmailBuilder.build(subject, "Your password reset code", """
                        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Reset your password</p>
                        <p style="margin:0 0 16px;">Use the code below to reset your password:</p>
                        """ + EmailBuilder.renderCode(code) + """
                        <p style="margin:0 0 24px;">Open the reset form directly with the button below. We'll prefill your email address and reset code from the link.</p>
                        <p style="margin:24px 0 0;font-size:13px;color:#6B6B6B;">If the button doesn't work, open this link: <a href="%1$s" style="color:#B5502F;">%1$s</a>.</p>
                        <p style="margin:8px 0 0;font-size:13px;color:#6B6B6B;">If you did not request a password reset, you can safely ignore this email.</p>
                        """.replace("%1$s", confirmUrl),
                        List.of(new EmailBuilder.Button("Reset my password", confirmUrl, true))));
            }
            case "CustomMessage_AdminCreateUser" -> {
                String subject = "You've been invited to CosplayResources";
                response.put("emailSubject", subject);
                response.put("emailMessage", EmailBuilder.build(subject, "Your CosplayResources account is ready", """
                        <p style="margin:0 0 8px;font-size:16px;font-weight:600;">Welcome to CosplayResources!</p>
                        <p style="margin:0 0 16px;">An account has been created for you. Use the credentials below to sign in:</p>
                        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px;">
                          <tr>
                            <td style="font-size:14px;padding:4px 0;">
                              <strong>Username:</strong>&nbsp;
                              <span style="font-family:'Courier New',Courier,monospace;">{username}</span>
                            </td>
                          </tr>
                          <tr>
                            <td style="font-size:14px;padding:4px 0;">
                              <strong>Temporary password:</strong>&nbsp;{password}
                            </td>
                          </tr>
                        </table>
                        <p style="margin:0 0 24px;font-size:14px;color:#6B6B6B;">After signing in, you'll be asked to set a new password before you can continue.</p>
                        """.replace("{username}", username).replace("{password}", EmailBuilder.renderTempPassword(code)),
                        List.of(new EmailBuilder.Button("Sign in to CosplayResources", appBaseUrl + "/login", true))));
            }
            default -> {
                // Leave the response untouched so Cognito sends its default message.
            }
        }
        return event;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> child(Map<String, Object> parent, String key) {
        return parent.get(key) instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    /** Returns the mutable {@code response} map of the event, creating it when Cognito sent none. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> response(Map<String, Object> event) {
        if (event.get("response") instanceof Map<?, ?> m) {
            try {
                ((Map<String, Object>) m).put("__probe", null);
                ((Map<String, Object>) m).remove("__probe");
                return (Map<String, Object>) m;
            } catch (UnsupportedOperationException e) {
                // fall through and replace with a mutable copy
            }
            Map<String, Object> copy = new LinkedHashMap<>((Map<String, Object>) m);
            event.put("response", copy);
            return copy;
        }
        Map<String, Object> created = new LinkedHashMap<>();
        event.put("response", created);
        return created;
    }
}
