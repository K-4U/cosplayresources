package nl.cosplayresources.infra;

import java.util.List;
import software.constructs.Node;
import software.amazon.awscdk.App;

/**
 * Deployment settings, read from CDK context ({@code -c key=value} or {@code cdk.context.json}).
 *
 * <table>
 *   <caption>Context keys</caption>
 *   <tr><td>{@code env}</td><td>Environment name, default {@code dev}. {@code prod} replaces Amplify's
 *       {@code main} branch: real Turnstile key, Sentry on, custom domains, resources retained.</td></tr>
 *   <tr><td>{@code certArn}</td><td>ACM certificate (us-east-1) for {@code cdn.} and {@code auth.} custom domains
 *       (was {@code CUSTOM_DOMAINS_CERT_ARN}). Required for prod.</td></tr>
 *   <tr><td>{@code siteCertArn}</td><td>ACM certificate (us-east-1) covering the apex and {@code www}. When absent
 *       the site is served on its cloudfront.net name only.</td></tr>
 *   <tr><td>{@code googleSecretName}</td><td>Secrets Manager secret with JSON keys {@code clientId} and
 *       {@code clientSecret}. Default {@code cosplayresources/<env>/google-oauth}.</td></tr>
 *   <tr><td>{@code discord}</td><td>{@code true} adds Discord as a custom OIDC identity provider on the user pool
 *       and offers it in the web app (open decision O6, off by default). Needs the secret below.</td></tr>
 *   <tr><td>{@code discordSecretName}</td><td>Secrets Manager secret with JSON keys {@code clientId} and
 *       {@code clientSecret} of the Discord application. Default {@code cosplayresources/<env>/discord-oauth}.</td></tr>
 *   <tr><td>{@code sentryDsn}, {@code release}</td><td>Backend Sentry DSN and release id (was
 *       {@code SENTRY_DSN_BACKEND}, {@code AWS_COMMIT_ID}).</td></tr>
 *   <tr><td>{@code skipChromiumLayer}</td><td>{@code true} to synthesize without the Chromium layer zip
 *       (screenshots will not work). For CI/synth checks only.</td></tr>
 *   <tr><td>{@code skipSharpLayer}</td><td>{@code true} to synthesize without the sharp layer built by
 *       {@code scripts/build-sharp-layer.mjs} (featured photos will not be resized). For CI/synth checks only.</td></tr>
 *   <tr><td>{@code skipSeed}</td><td>{@code true} to leave the tag tables unseeded (use when data is migrated).</td></tr>
 *   <tr><td>{@code customDomains}</td><td>prod only, default {@code true}. {@code false} deploys prod without the
 *       {@code cdn.}/{@code auth.}/site aliases, for while Amplify still holds those names.</td></tr>
 *   <tr><td>{@code prebuilt}</td><td>{@code true} deploys already-built artifacts (backend
 *       {@code <module>/target/function.zip}, frontend {@code dist/}) instead of building them during synth.</td></tr>
 *   <tr><td>{@code maintenance}</td><td>{@code true} makes the web app show the maintenance page (written to
 *       {@code config.json}, no rebuild needed).</td></tr>
 *   <tr><td>{@code importUserPool}</td><td>{@code true} synthesizes ONLY the user pool and its groups, for
 *       {@code cdk import} of the existing Amplify pool. See docs/migration/cutover.md.</td></tr>
 * </table>
 */
public record Settings(String env, String certArn, String siteCertArn, String googleSecretName, String sentryDsn,
        String release, boolean skipChromiumLayer, boolean skipSeed, boolean customDomains, boolean importUserPool,
        boolean prebuilt, boolean maintenance, boolean discord, String discordSecretName, boolean skipSharpLayer) {

    public static final String ROOT_DOMAIN = "cosplayresources.nl";
    public static final String CDN_DOMAIN = "cdn." + ROOT_DOMAIN;
    public static final String AUTH_DOMAIN = "auth." + ROOT_DOMAIN;
    public static final String SES_FROM = "no-reply@" + ROOT_DOMAIN;

    /** OAuth callback and logout URLs, identical to amplify/shared/config.ts. Also the CORS origins. */
    public static final List<String> APP_URLS = List.of(
            "http://localhost:5173/",
            "https://" + ROOT_DOMAIN + "/",
            "https://www." + ROOT_DOMAIN + "/");

    public static Settings from(App app) {
        Node node = app.getNode();
        String env = text(node, "env", "dev");
        if (!env.matches("[a-z][a-z0-9]{1,15}")) {
            throw new IllegalArgumentException("env must be lowercase alphanumeric, 2-16 chars: " + env);
        }
        String certArn = text(node, "certArn", null);
        if (certArn != null && !certArn.startsWith("arn:aws:acm:us-east-1:")) {
            throw new IllegalArgumentException("certArn must be an ACM certificate ARN in us-east-1");
        }
        boolean customDomains = !"false".equals(text(node, "customDomains", "true"));
        boolean importUserPool = "true".equals(text(node, "importUserPool", "false"));
        if (env.equals("prod") && customDomains && !importUserPool && certArn == null) {
            throw new IllegalArgumentException("certArn is required for env=prod (Cognito and CDN custom domains)");
        }
        return new Settings(env, certArn, text(node, "siteCertArn", null),
                text(node, "googleSecretName", "cosplayresources/" + env + "/google-oauth"),
                text(node, "sentryDsn", ""), text(node, "release", ""),
                "true".equals(text(node, "skipChromiumLayer", "false")),
                "true".equals(text(node, "skipSeed", "false")), customDomains, importUserPool,
                "true".equals(text(node, "prebuilt", "false")), "true".equals(text(node, "maintenance", "false")),
                "true".equals(text(node, "discord", "false")),
                text(node, "discordSecretName", "cosplayresources/" + env + "/discord-oauth"),
                "true".equals(text(node, "skipSharpLayer", "false")));
    }

    public boolean prod() {
        return env.equals("prod");
    }

    /** Whether the prod custom domain names are attached (needs certArn). */
    public boolean useCustomDomains() {
        return prod() && customDomains && certArn != null;
    }

    /**
     * Whether demo content is deployed: the FeaturedCosplay seed rows and their placeholder images. Only the
     * {@code dev} environment gets it, like Amplify only seeded {@code ampx sandbox} deployments.
     */
    public boolean demoContent() {
        return env.equals("dev");
    }

    /** Keys of the social sign-in providers on the user pool, as the web app's registry names them. */
    public List<String> socialProviders() {
        return discord ? List.of("google", "discord") : List.of("google");
    }

    public String appBaseUrl() {
        return prod() ? "https://" + ROOT_DOMAIN : "http://localhost:5173";
    }

    /** Browser origins allowed to call the API and upload to the bucket. */
    public List<String> origins() {
        return APP_URLS.stream().map(u -> u.substring(0, u.length() - 1)).toList();
    }

    public String resourceName(String suffix) {
        return "cosplayresources-" + env + "-" + suffix;
    }

    private static String text(Node node, String key, String fallback) {
        Object value = node.tryGetContext(key);
        return value == null || value.toString().isBlank() ? fallback : value.toString();
    }
}
