package nl.cosplayresources.infra.constructs;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.Settings;
import nl.cosplayresources.infra.constructs.JavaFunction.JavaFunctionProps;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.SecretValue;
import software.amazon.awscdk.SecretsManagerSecretOptions;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cognito.AccountRecovery;
import software.amazon.awscdk.services.cognito.AttributeMapping;
import software.amazon.awscdk.services.cognito.AuthFlow;
import software.amazon.awscdk.services.cognito.AutoVerifiedAttrs;
import software.amazon.awscdk.services.cognito.CfnManagedLoginBranding;
import software.amazon.awscdk.services.cognito.CfnUserPoolGroup;
import software.amazon.awscdk.services.cognito.CognitoDomainOptions;
import software.amazon.awscdk.services.cognito.CustomDomainOptions;
import software.amazon.awscdk.services.cognito.ICustomAttribute;
import software.amazon.awscdk.services.cognito.ManagedLoginVersion;
import software.amazon.awscdk.services.cognito.OAuthFlows;
import software.amazon.awscdk.services.cognito.OAuthScope;
import software.amazon.awscdk.services.cognito.OAuthSettings;
import software.amazon.awscdk.services.cognito.ProviderAttribute;
import software.amazon.awscdk.services.cognito.SignInAliases;
import software.amazon.awscdk.services.cognito.StandardAttribute;
import software.amazon.awscdk.services.cognito.StandardAttributes;
import software.amazon.awscdk.services.cognito.StringAttribute;
import software.amazon.awscdk.services.cognito.UserPool;
import software.amazon.awscdk.services.cognito.UserPoolClient;
import software.amazon.awscdk.services.cognito.UserPoolClientIdentityProvider;
import software.amazon.awscdk.services.cognito.UserPoolClientOptions;
import software.amazon.awscdk.services.cognito.UserPoolDomain;
import software.amazon.awscdk.services.cognito.UserPoolDomainOptions;
import software.amazon.awscdk.services.cognito.UserPoolEmail;
import software.amazon.awscdk.services.cognito.OidcAttributeRequestMethod;
import software.amazon.awscdk.services.cognito.UserPoolIdentityProviderGoogle;
import software.amazon.awscdk.services.cognito.UserPoolIdentityProviderOidc;
import software.amazon.awscdk.services.cognito.UserPoolSESOptions;
import software.amazon.awscdk.services.cognito.UserPoolTriggers;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.IGrantable;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Code;
import software.constructs.Construct;

/**
 * Cognito (parity section 3): the user pool with its attributes, groups, Google federation (and, when switched on
 * with {@code -c discord=true}, Discord as a custom OIDC provider), the web app client, the hosted domain, and the
 * seven trigger functions.
 *
 * <p>The pool's construct id and its create-only settings (sign-in aliases, custom attributes) must never change:
 * CloudFormation would replace the pool, which deletes every user.
 */
public class Auth extends Construct {
    public static final List<String> GROUPS = List.of("Admin", "Moderator", "User", "Cosplayer", "Photographer");

    /** Identity provider name; see the registry in FederatedUsernames. */
    public static final String DISCORD = "Discord";

    /**
     * @param settings      deployment settings
     * @param defaults      shared Lambda settings
     * @param functionsCode the {@code functions} package with the trigger handlers; null builds only the pool and
     *                      groups (the {@code importUserPool} phase), with no triggers, client or domain
     */
    public record AuthProps(Settings settings, LambdaDefaults defaults, Code functionsCode) {
    }

    private final UserPool userPool;
    private UserPoolClient client;
    private String hostedDomain;
    private String customDomainTarget;

    public Auth(Construct scope, String id, AuthProps props) {
        super(scope, id);
        Settings settings = props.settings();
        RemovalPolicy removal = settings.prod() ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;

        UserPoolTriggers triggers = props.functionsCode() == null ? null
                : createTriggers(props.defaults(), props.functionsCode());
        userPool = createUserPool(settings, triggers, removal);
        for (String group : GROUPS) {
            CfnUserPoolGroup cfnGroup = CfnUserPoolGroup.Builder.create(this, group + "Group")
                    .userPoolId(userPool.getUserPoolId()).groupName(group).build();
            // Deleting a group drops its memberships (Admin, Moderator), so groups are kept like the pool.
            cfnGroup.applyRemovalPolicy(removal);
        }
        if (props.functionsCode() == null) return;

        client = createClient(settings);
        hostedDomain = createDomain(settings);
    }

    /** Cognito waits at most 5 seconds for a trigger, hence SnapStart and a generous memory size. */
    private UserPoolTriggers createTriggers(LambdaDefaults defaults, Code code) {
        Settings settings = defaults.settings();
        // A trigger cannot reference the pool it is attached to (CloudFormation cycle), so trigger permissions are
        // scoped to the user pools of this account and region instead of the single pool ARN.
        Stack stack = Stack.of(this);
        String anyPool = "arn:aws:cognito-idp:" + stack.getRegion() + ":" + stack.getAccount() + ":userpool/*";

        JavaFunction preSignUp = trigger(defaults, code, "preSignUp",
                Map.of("TURNSTILE_USE_REAL_KEY", settings.prod() ? "true" : "false"));
        preSignUp.addToRolePolicy(allow(List.of("ssm:GetParameter"),
                "arn:aws:ssm:" + stack.getRegion() + ":" + stack.getAccount() + ":parameter/turnstile/*"));

        JavaFunction postConfirmation = trigger(defaults, code, "postConfirmation", Map.of());
        postConfirmation.addToRolePolicy(allow(List.of("cognito-idp:AdminAddUserToGroup"), anyPool));

        JavaFunction postAuthentication = trigger(defaults, code, "postAuthentication", Map.of());
        postAuthentication.addToRolePolicy(allow(
                List.of("cognito-idp:AdminUpdateUserAttributes", "cognito-idp:AdminAddUserToGroup"), anyPool));

        JavaFunction verify = trigger(defaults, code, "verifyAuthChallengeResponse", Map.of());
        verify.addToRolePolicy(allow(
                List.of("cognito-idp:AdminGetUser", "cognito-idp:AdminUpdateUserAttributes"), anyPool));

        return UserPoolTriggers.builder()
                .preSignUp(preSignUp.live())
                .postConfirmation(postConfirmation.live())
                .postAuthentication(postAuthentication.live())
                .defineAuthChallenge(trigger(defaults, code, "defineAuthChallenge", Map.of()).live())
                .createAuthChallenge(trigger(defaults, code, "createAuthChallenge", Map.of()).live())
                .verifyAuthChallengeResponse(verify.live())
                .customMessage(trigger(defaults, code, "customMessage",
                        Map.of("APP_BASE_URL", settings.appBaseUrl())).live())
                .build();
    }

    private JavaFunction trigger(LambdaDefaults defaults, Code code, String handlerName, Map<String, String> env) {
        String id = Character.toUpperCase(handlerName.charAt(0)) + handlerName.substring(1);
        return new JavaFunction(this, id, JavaFunctionProps.of(defaults, code, handlerName)
                .withEnvironment(env)
                .withTimeout(Duration.seconds(15)));
    }

    private UserPool createUserPool(Settings settings, UserPoolTriggers triggers, RemovalPolicy removal) {
        Map<String, ICustomAttribute> custom = new LinkedHashMap<>();
        for (String name : List.of("pronouns", "lastSeen", "passwordSetAt", "linkToken", "linkTokenExp")) {
            custom.put(name, StringAttribute.Builder.create().mutable(true).build());
        }
        return UserPool.Builder.create(this, "UserPool")
                .userPoolName(settings.resourceName("users"))
                .selfSignUpEnabled(true)
                // Username is the primary identifier, email is an alias: sign in with either.
                .signInAliases(SignInAliases.builder().username(true).email(true).build())
                .autoVerify(AutoVerifiedAttrs.builder().email(true).build())
                .standardAttributes(StandardAttributes.builder()
                        .email(StandardAttribute.builder().required(true).mutable(true).build())
                        .nickname(StandardAttribute.builder().required(false).mutable(true).build())
                        .build())
                .customAttributes(custom)
                .accountRecovery(AccountRecovery.EMAIL_ONLY)
                .email(UserPoolEmail.withSES(UserPoolSESOptions.builder()
                        .fromEmail(Settings.SES_FROM)
                        .fromName("CosplayResources.nl")
                        .sesRegion("eu-central-1")
                        .build()))
                .lambdaTriggers(triggers)
                .deletionProtection(settings.prod())
                .removalPolicy(removal)
                .build();
    }

    private UserPoolClient createClient(Settings settings) {
        // Credentials stay in Secrets Manager and are resolved by CloudFormation at deploy time.
        UserPoolIdentityProviderGoogle google = UserPoolIdentityProviderGoogle.Builder.create(this, "Google")
                .userPool(userPool)
                .clientId(googleSecret(settings, "clientId").unsafeUnwrap())
                .clientSecretValue(googleSecret(settings, "clientSecret"))
                // Without 'email' Cognito rejects the sign-in: the pool requires the email attribute.
                .scopes(List.of("openid", "profile", "email"))
                .attributeMapping(AttributeMapping.builder()
                        .email(ProviderAttribute.GOOGLE_EMAIL)
                        .profilePicture(ProviderAttribute.GOOGLE_PICTURE)
                        // Needed by the account-linking eligibility check (verified emails only).
                        .emailVerified(ProviderAttribute.GOOGLE_EMAIL_VERIFIED)
                        .build())
                .build();

        // Discord has no built-in Cognito provider, but publishes OIDC discovery at
        // https://discord.com/.well-known/openid-configuration. The provider name becomes the federated username
        // prefix (`Discord_<sub>`) and the ProviderName of AdminLinkProviderForUser: it must equal the registry
        // entry in FederatedUsernames (backend) and frontend/src/config/authProviders.ts.
        UserPoolIdentityProviderOidc discord = settings.discord() ? createDiscord(settings) : null;

        List<UserPoolClientIdentityProvider> providers = new java.util.ArrayList<>(List.of(
                UserPoolClientIdentityProvider.COGNITO, UserPoolClientIdentityProvider.GOOGLE));
        if (discord != null) providers.add(UserPoolClientIdentityProvider.custom(DISCORD));

        UserPoolClient webClient = userPool.addClient("WebClient", UserPoolClientOptions.builder()
                .userPoolClientName(settings.resourceName("web"))
                .generateSecret(false)
                .authFlows(AuthFlow.builder()
                        .userSrp(true)
                        .user(true)
                        // Silent re-auth after account linking (define/create/verify challenge triggers).
                        .custom(true)
                        // Password proof inside link-federated-account (AdminInitiateAuth).
                        .adminUserPassword(true)
                        .build())
                .accessTokenValidity(Duration.minutes(15))
                .idTokenValidity(Duration.minutes(15))
                .refreshTokenValidity(Duration.days(7))
                .oAuth(OAuthSettings.builder()
                        .flows(OAuthFlows.builder().authorizationCodeGrant(true).build())
                        .scopes(List.of(OAuthScope.PHONE, OAuthScope.EMAIL, OAuthScope.OPENID, OAuthScope.PROFILE,
                                OAuthScope.COGNITO_ADMIN))
                        .callbackUrls(Settings.APP_URLS)
                        .logoutUrls(Settings.APP_URLS)
                        .build())
                .supportedIdentityProviders(providers)
                .preventUserExistenceErrors(true)
                .build());
        webClient.getNode().addDependency(google);
        if (discord != null) webClient.getNode().addDependency(discord);
        return webClient;
    }

    private UserPoolIdentityProviderOidc createDiscord(Settings settings) {
        return UserPoolIdentityProviderOidc.Builder.create(this, DISCORD)
                .userPool(userPool)
                .name(DISCORD)
                .clientId(secret(settings.discordSecretName(), "clientId").unsafeUnwrap())
                // Resolved by CloudFormation at deploy time; the value never enters the template or the code.
                .clientSecret(secret(settings.discordSecretName(), "clientSecret").unsafeUnwrap())
                .issuerUrl("https://discord.com")
                // openid -> id_token/userinfo, identify -> profile claims, email -> email claim.
                .scopes(List.of("openid", "identify", "email"))
                .attributeRequestMethod(OidcAttributeRequestMethod.GET)
                // Discord's userinfo may omit email_verified; Cognito then marks the email unverified, so the
                // verified-email gate of account linking simply does not offer linking.
                .attributeMapping(AttributeMapping.builder()
                        .email(ProviderAttribute.other("email"))
                        .emailVerified(ProviderAttribute.other("email_verified"))
                        .profilePicture(ProviderAttribute.other("picture"))
                        .build())
                .build();
    }

    private static SecretValue googleSecret(Settings settings, String field) {
        return secret(settings.googleSecretName(), field);
    }

    private static SecretValue secret(String secretName, String field) {
        return SecretValue.secretsManager(secretName, SecretsManagerSecretOptions.builder().jsonField(field).build());
    }

    /** Returns the host the frontend uses for OAuth redirects. */
    private String createDomain(Settings settings) {
        if (settings.useCustomDomains()) {
            UserPoolDomain domain = userPool.addDomain("CustomDomain", UserPoolDomainOptions.builder()
                    .customDomain(CustomDomainOptions.builder()
                            .domainName(Settings.AUTH_DOMAIN)
                            .certificate(Certificate.fromCertificateArn(this, "Certificate", settings.certArn()))
                            .build())
                    .managedLoginVersion(ManagedLoginVersion.NEWER_MANAGED_LOGIN)
                    .build());
            // Managed login v2 shows an error page until a branding style exists.
            CfnManagedLoginBranding.Builder.create(this, "ManagedLoginBranding")
                    .userPoolId(userPool.getUserPoolId())
                    .useCognitoProvidedValues(true)
                    .build();
            customDomainTarget = domain.getCloudFrontEndpoint();
            return Settings.AUTH_DOMAIN;
        }
        Stack stack = Stack.of(this);
        String prefix = settings.resourceName(stack.getAccount());
        userPool.addDomain("PrefixDomain", UserPoolDomainOptions.builder()
                .cognitoDomain(CognitoDomainOptions.builder().domainPrefix(prefix).build())
                .build());
        return prefix + ".auth." + stack.getRegion() + ".amazoncognito.com";
    }

    private static PolicyStatement allow(List<String> actions, String resource) {
        return PolicyStatement.Builder.create().effect(Effect.ALLOW).actions(actions)
                .resources(List.of(resource)).build();
    }

    public UserPool userPool() {
        return userPool;
    }

    public UserPoolClient client() {
        return client;
    }

    /** Host of the hosted UI / OAuth endpoints. */
    public String hostedDomain() {
        return hostedDomain;
    }

    /** CloudFront target for the {@code auth.} CNAME; null without custom domains. */
    public String customDomainTarget() {
        return customDomainTarget;
    }

    /** Lets {@code grantee} call the given Cognito user-administration actions on this pool only. */
    public void grantUserAdministration(IGrantable grantee, String... actions) {
        userPool.grant(grantee, actions);
    }
}
