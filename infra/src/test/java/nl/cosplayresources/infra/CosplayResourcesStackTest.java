package nl.cosplayresources.infra;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

/**
 * Fine-grained assertions on the synthesized template. Covers what would hurt most if it regressed: stable logical
 * ids of the user pool and groups (the import mapping depends on them), retained stateful resources in prod, route
 * authorization matching api-routes.json, and SnapStart functions only invoked through their alias.
 */
class CosplayResourcesStackTest {
    /** Logical ids used in docs/migration/import-mapping.example.json. Changing them breaks the pool import. */
    static final Map<String, String> IMPORT_IDS = Map.of(
            "AuthUserPool8115E87F", "AWS::Cognito::UserPool",
            "AuthAdminGroup9B286F1A", "AWS::Cognito::UserPoolGroup",
            "AuthModeratorGroup40C19C7E", "AWS::Cognito::UserPoolGroup",
            "AuthUserGroup248BAA3C", "AWS::Cognito::UserPoolGroup",
            "AuthCosplayerGroupECE53A4D", "AWS::Cognito::UserPoolGroup",
            "AuthPhotographerGroupE22AFC24", "AWS::Cognito::UserPoolGroup");

    private static Template synth(Map<String, String> context) {
        return synthApp(context).template();
    }

    private record Synth(App app, Template template) {
    }

    private static Synth synthApp(Map<String, String> context) {
        Map<String, Object> ctx = new HashMap<>(context);
        ctx.put("skipChromiumLayer", "true");
        ctx.put("skipSharpLayer", "true");
        // Do not run the Maven and npm builds during tests: no stack is selected for bundling.
        ctx.put("aws:cdk:bundling-stacks", List.of());
        App app = App.Builder.create().context(ctx).build();
        Settings settings = Settings.from(app);
        CosplayResourcesStack stack = new CosplayResourcesStack(app, "Test", StackProps.builder()
                .env(Environment.builder().account("111111111111").region("eu-central-1").build())
                .build(), settings);
        return new Synth(app, Template.fromStack(stack));
    }


    @SuppressWarnings("unchecked")
    private static Map<String, Map<String, Object>> resources(Template template, String type) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        template.findResources(type).forEach((id, body) -> out.put(id, (Map<String, Object>) body));
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> properties(Map<String, Object> resource) {
        return (Map<String, Object>) resource.get("Properties");
    }

    @Test
    void importPhaseContainsOnlyThePoolAndGroupsWithStableIds() {
        Template template = synth(Map.of("env", "prod", "importUserPool", "true"));
        Map<String, Map<String, Object>> all = new LinkedHashMap<>();
        Map<String, Object> json = template.toJSON();
        @SuppressWarnings("unchecked")
        Map<String, Map<String, Object>> res = (Map<String, Map<String, Object>>) json.get("Resources");
        res.forEach((id, body) -> {
            if (!"AWS::CDK::Metadata".equals(body.get("Type"))) all.put(id, body);
        });
        assertEquals(IMPORT_IDS.keySet(), all.keySet());
        all.forEach((id, body) -> {
            assertEquals(IMPORT_IDS.get(id), body.get("Type"), id);
            assertEquals("Retain", body.get("DeletionPolicy"), id);
        });
    }

    @Test
    void importMappingExampleUsesTheSameLogicalIds() throws Exception {
        JsonNode mapping = new ObjectMapper().readTree(new File("../docs/migration/import-mapping.example.json"));
        Set<String> ids = new TreeSet<>();
        mapping.fieldNames().forEachRemaining(ids::add);
        assertEquals(new TreeSet<>(IMPORT_IDS.keySet()), ids);
    }

    @Test
    void fullStackKeepsPoolAndGroupLogicalIds() {
        Template template = synth(Map.of("env", "dev"));
        Set<String> ids = new TreeSet<>(resources(template, "AWS::Cognito::UserPool").keySet());
        ids.addAll(resources(template, "AWS::Cognito::UserPoolGroup").keySet());
        assertEquals(new TreeSet<>(IMPORT_IDS.keySet()), ids);
    }

    @Test
    void userPoolMatchesTheAmplifyPool() {
        Template template = synth(Map.of("env", "dev"));
        template.hasResourceProperties("AWS::Cognito::UserPool", Map.of(
                "AliasAttributes", List.of("email"),
                "AutoVerifiedAttributes", List.of("email"),
                "Schema", Match.arrayWith(List.of(
                        Map.of("Name", "email", "Required", true, "Mutable", true),
                        Map.of("Name", "pronouns", "AttributeDataType", "String", "Mutable", true),
                        Map.of("Name", "linkToken", "AttributeDataType", "String", "Mutable", true),
                        Map.of("Name", "linkTokenExp", "AttributeDataType", "String", "Mutable", true))),
                "LambdaConfig", Match.objectLike(Map.of(
                        "PreSignUp", Match.anyValue(),
                        "PostConfirmation", Match.anyValue(),
                        "PostAuthentication", Match.anyValue(),
                        "DefineAuthChallenge", Match.anyValue(),
                        "CreateAuthChallenge", Match.anyValue(),
                        "VerifyAuthChallengeResponse", Match.anyValue(),
                        "CustomMessage", Match.anyValue()))));
        template.hasResourceProperties("AWS::Cognito::UserPoolClient", Map.of(
                "ExplicitAuthFlows", Match.arrayWith(List.of("ALLOW_ADMIN_USER_PASSWORD_AUTH", "ALLOW_CUSTOM_AUTH")),
                "AccessTokenValidity", 15,
                "IdTokenValidity", 15));
    }

    @Test
    void tablesHaveTheBackendModelsAndAuditIndexes() {
        Template template = synth(Map.of("env", "dev"));
        // 17 models (incl. the composite-key ModuleSettings and Draft) + the search rate-limit counters.
        template.resourceCountIs("AWS::DynamoDB::GlobalTable", 18);
        template.hasResourceProperties("AWS::DynamoDB::GlobalTable", Map.of(
                "TableName", "cosplayresources-dev-ModuleSettings",
                "KeySchema", List.of(Map.of("AttributeName", "userId", "KeyType", "HASH"),
                        Map.of("AttributeName", "moduleKey", "KeyType", "RANGE"))));
        template.hasResourceProperties("AWS::DynamoDB::GlobalTable", Map.of(
                "TableName", "cosplayresources-dev-Draft",
                "KeySchema", List.of(Map.of("AttributeName", "entityType", "KeyType", "HASH"),
                        Map.of("AttributeName", "entityId", "KeyType", "RANGE"))));
        assertTrue(resources(template, "AWS::DynamoDB::GlobalTable").values().stream()
                .noneMatch(t -> String.valueOf(properties(t).get("TableName")).endsWith("UserSettings")));
        template.hasResourceProperties("AWS::DynamoDB::GlobalTable", Map.of(
                "TableName", "cosplayresources-dev-AuditLog",
                "GlobalSecondaryIndexes", Match.arrayWith(List.of(
                        Match.objectLike(Map.of("IndexName", "byEntityType")),
                        Match.objectLike(Map.of("IndexName", "byActorId")),
                        Match.objectLike(Map.of("IndexName", "byEntityId"))))));
        template.hasResourceProperties("AWS::DynamoDB::GlobalTable", Map.of(
                "TableName", "cosplayresources-dev-Store",
                "StreamSpecification", Map.of("StreamViewType", "NEW_AND_OLD_IMAGES")));
    }

    @Test
    void prodRetainsStatefulResources() {
        Template template = synth(Map.of("env", "prod", "customDomains", "false"));
        for (String type : List.of("AWS::DynamoDB::GlobalTable", "AWS::Cognito::UserPool",
                "AWS::Cognito::UserPoolGroup")) {
            resources(template, type).forEach((id, body) -> {
                // The search rate-limit counters live for minutes: nothing to keep.
                if (id.startsWith("SearchRateLimit")) assertEquals("Delete", body.get("DeletionPolicy"), id);
                else assertEquals("Retain", body.get("DeletionPolicy"), id);
            });
        }
        long retainedBuckets = resources(template, "AWS::S3::Bucket").values().stream()
                .filter(b -> "Retain".equals(b.get("DeletionPolicy"))).count();
        assertEquals(1, retainedBuckets, "asset bucket retained, site bucket disposable");
    }

    @Test
    void routesFollowApiRoutesJson() throws Exception {
        Template template = synth(Map.of("env", "dev"));
        Map<String, String> auth = new HashMap<>();
        resources(template, "AWS::ApiGatewayV2::Route").values().forEach(body -> {
            Map<String, Object> props = properties(body);
            auth.put((String) props.get("RouteKey"), (String) props.get("AuthorizationType"));
        });
        JsonNode routes = new ObjectMapper().readTree(new File(CosplayResourcesStack.ROUTES_FILE));

        for (String method : List.of("POST", "PATCH", "DELETE")) {
            assertEquals("JWT", auth.get(method + " /api/{proxy+}"), method);
            assertEquals("JWT", auth.get(method + " /api/account/{proxy+}"), method);
        }
        assertEquals("NONE", auth.get("GET /api/{proxy+}"));
        // Search: guests on the public route, signed-in people on the same function behind the authorizer.
        assertEquals("NONE", auth.get("GET /api/search"));
        assertEquals("JWT", auth.get("GET /api/search/member"));
        for (JsonNode prefix : routes.get("authenticatedGetPrefixes")) {
            String p = prefix.asText();
            String key = p.equals("/api/account") ? "GET /api/account/{proxy+}" : "GET " + p + "/{proxy+}";
            assertEquals("JWT", auth.get(key), key);
        }
        for (JsonNode route : routes.get("publicGetRoutes")) {
            assertEquals("NONE", auth.get("GET " + route.asText()), route.asText());
        }
        assertFalse(auth.keySet().stream().anyMatch(k -> k.startsWith("ANY ")), "ANY would send OPTIONS to the authorizer");
    }

    @Test
    void snapStartFunctionsAreOnlyInvokedThroughTheirAlias() {
        Template template = synth(Map.of("env", "dev"));
        Map<String, Map<String, Object>> functions = resources(template, "AWS::Lambda::Function");
        Set<String> snapStart = new TreeSet<>();
        functions.forEach((id, body) -> {
            Map<String, Object> props = properties(body);
            if (props.containsKey("SnapStart")) snapStart.add(id);
            if ("java21".equals(props.get("Runtime"))) {
                assertEquals("io.quarkus.amazon.lambda.runtime.QuarkusStreamHandler::handleRequest",
                        props.get("Handler"), id);
            }
        });
        assertEquals(9, snapStart.size(), "7 triggers + Api + Account: " + snapStart);

        Set<String> aliased = new TreeSet<>();
        resources(template, "AWS::Lambda::Alias").values().forEach(body -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> fn = (Map<String, Object>) properties(body).get("FunctionName");
            aliased.add(String.valueOf(fn.get("Ref")));
        });
        assertEquals(snapStart, aliased);

        // Every pool trigger and every API integration must reference an alias, never a bare function.
        Set<String> aliasIds = resources(template, "AWS::Lambda::Alias").keySet();
        Map<String, Object> pool = properties(resources(template, "AWS::Cognito::UserPool").values().iterator().next());
        @SuppressWarnings("unchecked")
        Map<String, Map<String, Object>> triggers = (Map<String, Map<String, Object>>) pool.get("LambdaConfig");
        assertEquals(7, triggers.size());
        triggers.forEach((name, ref) -> assertTrue(aliasIds.contains(String.valueOf(ref.get("Ref"))), name + " " + ref));
        Map<String, Map<String, Object>> integrations = resources(template, "AWS::ApiGatewayV2::Integration");
        assertEquals(3, integrations.size(), "Api, Account and Search");
        integrations.forEach((id, body) -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> uri = (Map<String, Object>) properties(body).get("IntegrationUri");
            // The Python search function has no SnapStart, so it is invoked directly.
            if (id.contains("SearchIntegration")) return;
            assertTrue(aliasIds.contains(String.valueOf(uri.get("Ref"))), id + " " + uri);
        });
    }

    @Test
    void webAppIsDeployedWithRuntimeConfigAndCacheHeaders() {
        Template template = synth(Map.of("env", "dev"));
        // Two for the web app, one for the demo images of the featured photos (dev only).
        template.resourceCountIs("Custom::CDKBucketDeployment", 3);
        // Hashed build output: cached for a year, old chunks kept for open tabs.
        template.hasResourceProperties("Custom::CDKBucketDeployment", Map.of(
                "SystemMetadata", Map.of("cache-control", "public, max-age=31536000, immutable"),
                "Prune", false,
                "Include", List.of("assets/*")));
        // index.html, public files and config.json: always revalidated, and the distribution is invalidated.
        template.hasResourceProperties("Custom::CDKBucketDeployment", Map.of(
                "SystemMetadata", Map.of("cache-control", "public, max-age=0, must-revalidate"),
                "Exclude", List.of("assets/*"),
                "DistributionPaths", List.of("/*")));

    }

    @Test
    void configJsonHasEveryValueTheFrontendReads() throws Exception {
        Synth synth = synthApp(Map.of("env", "dev", "maintenance", "true"));
        // Source.jsonData stages config.json as an asset file in the cloud assembly.
        List<Path> configs;
        try (var files = Files.walk(Path.of(synth.app().getOutdir()))) {
            configs = files.filter(path -> path.getFileName().toString().equals("config.json")).toList();
        }
        assertEquals(1, configs.size(), configs.toString());
        JsonNode config = new ObjectMapper().readTree(configs.get(0).toFile());
        Set<String> keys = new TreeSet<>();
        config.fieldNames().forEachRemaining(keys::add);
        assertEquals(new TreeSet<>(Set.of("region", "userPoolId", "userPoolClientId", "cognitoDomain", "apiUrl",
                "cdnDomain", "turnstileSiteKey", "maintenance", "socialProviders")), keys);
        assertEquals(List.of("google"), new ObjectMapper().convertValue(config.get("socialProviders"), List.class));
        assertTrue(config.get("maintenance").asBoolean());
        assertEquals("1x00000000000000000000AA", config.get("turnstileSiteKey").asText());
    }

    @Test
    void prodTakesTheTurnstileSiteKeyFromSsm() {
        Template template = synth(Map.of("env", "prod", "customDomains", "false"));
        String parameters = template.toJSON().get("Parameters").toString();
        assertTrue(parameters.contains("/turnstile/SITE_KEY"), parameters);
    }

    @Test
    void accountFunctionIsTheOnlyHttpFunctionWithCognitoAdmin() {
        Template template = synth(Map.of("env", "dev"));
        String policies = new ObjectMapper().valueToTree(resources(template, "AWS::IAM::Policy")).toString();
        assertTrue(policies.contains("cognito-idp:AdminLinkProviderForUser"));
        // CDK collapses the repeated "Api/Api" path, so the Api function's policy id starts with ApiServiceRole.
        Map<String, Map<String, Object>> apiPolicies = new LinkedHashMap<>();
        resources(template, "AWS::IAM::Policy").forEach((id, body) -> {
            if (id.startsWith("ApiServiceRoleDefaultPolicy")) apiPolicies.put(id, body);
        });
        assertEquals(1, apiPolicies.size(), "Api function policy not found");
        apiPolicies.values().forEach(body ->
                assertFalse(body.toString().contains("cognito-idp"), "Api function must not administer Cognito"));
        resources(template, "AWS::IAM::Policy").forEach((id, body) -> {
            if (id.startsWith("ApiAccountServiceRole")) {
                assertTrue(body.toString().contains("cognito-idp:AdminLinkProviderForUser"), id);
                assertTrue(body.toString().contains("ses:SendEmail"), id);
                // Avatar import: S3 writes limited to profile-pics/.
                assertTrue(body.toString().contains("profile-pics/*"), id);
            }
        });
    }

    @Test
    void discordIsOffByDefaultAndOptInThroughContext() throws Exception {
        Template off = synth(Map.of("env", "dev"));
        off.resourceCountIs("AWS::Cognito::UserPoolIdentityProvider", 1);
        off.hasResourceProperties("AWS::Cognito::UserPoolClient", Map.of(
                "SupportedIdentityProviders", List.of("COGNITO", "Google")));

        Synth on = synthApp(Map.of("env", "dev", "discord", "true"));
        on.template().resourceCountIs("AWS::Cognito::UserPoolIdentityProvider", 2);
        on.template().hasResourceProperties("AWS::Cognito::UserPoolIdentityProvider", Map.of(
                "ProviderName", "Discord",
                "ProviderType", "OIDC",
                "ProviderDetails", Match.objectLike(Map.of(
                        "oidc_issuer", "https://discord.com",
                        "authorize_scopes", "openid identify email")),
                "AttributeMapping", Map.of("email", "email", "email_verified", "email_verified",
                        "picture", "picture")));
        on.template().hasResourceProperties("AWS::Cognito::UserPoolClient", Map.of(
                "SupportedIdentityProviders", List.of("COGNITO", "Google", "Discord")));
        // The credentials are CloudFormation dynamic references to Secrets Manager, never literal values.
        String template = new ObjectMapper().writeValueAsString(on.template().toJSON());
        assertTrue(template.contains("secretsmanager:cosplayresources/dev/discord-oauth:SecretString:clientSecret"),
                "client secret must come from Secrets Manager");

        List<Path> configs;
        try (var files = Files.walk(Path.of(on.app().getOutdir()))) {
            configs = files.filter(path -> path.getFileName().toString().equals("config.json")).toList();
        }
        assertEquals(List.of("google", "discord"),
                new ObjectMapper().convertValue(new ObjectMapper().readTree(configs.get(0).toFile())
                        .get("socialProviders"), List.class));
    }

    @Test
    void featuredPhotosAreNeverServedFromOriginalsAndVariantsAreCachedForAYear() {
        Template template = synth(Map.of("env", "dev"));
        // Edge: a CloudFront Function answers 403 for originals; variants get the immutable cache policy.
        template.hasResourceProperties("AWS::CloudFront::Function", Map.of(
                "FunctionCode", Match.stringLikeRegexp("statusCode: 403")));
        assertCacheBehavior(template, Map.of(
                "PathPattern", "featured/originals/*",
                "FunctionAssociations", Match.arrayWith(List.of(Match.objectLike(Map.of("EventType", "viewer-request"))))));
        assertCacheBehavior(template, Map.of("PathPattern", "featured/resized/*", "Compress", true));
        template.hasResourceProperties("AWS::CloudFront::CachePolicy", Map.of(
                "CachePolicyConfig", Match.objectLike(Map.of(
                        "MinTTL", 31536000, "DefaultTTL", 31536000, "MaxTTL", 31536000))));
        // Origin: a bucket policy Deny for CloudFront on originals, in case a request slips past the behavior.
        Map<String, Object> deny = Map.of(
                "Sid", "DenyCloudFrontFeaturedOriginals",
                "Effect", "Deny",
                "Action", "s3:GetObject",
                "Principal", Map.of("Service", "cloudfront.amazonaws.com"));
        template.hasResourceProperties("AWS::S3::BucketPolicy", Map.of(
                "PolicyDocument", Match.objectLike(Map.of("Statement",
                        Match.arrayWith(List.of(Match.objectLike(deny)))))));
    }

    private static void assertCacheBehavior(Template template, Map<String, Object> behavior) {
        Object behaviors = Match.arrayWith(List.of(Match.objectLike(behavior)));
        Object config = Match.objectLike(Map.of("CacheBehaviors", behaviors));
        template.hasResourceProperties("AWS::CloudFront::Distribution", Map.of("DistributionConfig", config));
    }

    @Test
    void resizeFunctionRunsOnUploadsToOriginalsWithLeastPrivilegeAccess() throws Exception {
        Template template = synth(Map.of("env", "dev"));
        // The bucket sends its events to EventBridge ...
        template.hasResourceProperties("Custom::S3BucketNotifications", Map.of(
                "NotificationConfiguration", Match.objectLike(Map.of("EventBridgeConfiguration", Match.anyValue()))));
        // ... and the rule only matches "Object Created" below featured/originals/.
        template.hasResourceProperties("AWS::Events::Rule", Map.of(
                "EventPattern", Match.objectLike(Map.of(
                        "source", List.of("aws.s3"),
                        "detail-type", List.of("Object Created"),
                        "detail", Match.objectLike(Map.of("object", Map.of("key",
                                List.of(Map.of("prefix", "featured/originals/")))))))));
        template.hasResourceProperties("AWS::Lambda::Function", Map.of(
                "FunctionName", "cosplayresources-dev-FeaturedResize",
                "Runtime", "nodejs22.x",
                "Architectures", List.of("arm64"),
                "Handler", "index.handler",
                "Environment", Match.objectLike(Map.of("Variables", Match.objectLike(Map.of(
                        "BUCKET_NAME", Match.anyValue(), "FEATURED_TABLE", Match.anyValue(),
                        "CDN_DISTRIBUTION_ID", Match.anyValue()))))));

        // Object access is limited to featured/*; listing is limited to that prefix by a condition.
        String resizePolicy = rolePolicies(template, "FeaturedImagesResizeServiceRole");
        assertTrue(resizePolicy.contains("s3:PutObject"), resizePolicy);
        assertTrue(resizePolicy.contains("/featured/*"), resizePolicy);
        assertTrue(resizePolicy.contains("s3:prefix=[featured/*]"), resizePolicy);
        assertTrue(resizePolicy.contains("cloudfront:CreateInvalidation"), resizePolicy);
        assertFalse(resizePolicy.contains("profile-pics") || resizePolicy.contains("screenshots"), resizePolicy);
    }

    /**
     * Every statement of the role whose logical id starts with {@code rolePrefix}: the default policy and, when CDK
     * split a large policy, the overflow managed policy.
     */
    private static String rolePolicies(Template template, String rolePrefix) {
        StringBuilder all = new StringBuilder();
        for (String type : List.of("AWS::IAM::Policy", "AWS::IAM::ManagedPolicy")) {
            resources(template, type).forEach((id, body) -> {
                if (id.startsWith(rolePrefix)) all.append(body);
            });
        }
        assertFalse(all.isEmpty(), "no policy for " + rolePrefix);
        return all.toString();
    }

    @Test
    void apiCanPurgeFeaturedEntriesButOnlyBelowFeatured() {
        Template template = synth(Map.of("env", "dev"));
        template.hasResourceProperties("AWS::Lambda::Function", Map.of(
                "FunctionName", "cosplayresources-dev-Api",
                "Environment", Match.objectLike(Map.of("Variables", Match.objectLike(Map.of(
                        "TABLE_FEATURED_COSPLAY", Match.anyValue(), "CDN_DISTRIBUTION_ID", Match.anyValue()))))));
        String api = rolePolicies(template, "ApiServiceRole");
        assertTrue(api.contains("cloudfront:CreateInvalidation"), "needs to invalidate removed variants");
        assertTrue(api.contains("s3:prefix=[featured/*]"), "listing is limited to featured/");
        assertFalse(api.contains("cognito-idp"));
    }

    @Test
    void demoContentIsOnlyDeployedToDev() throws Exception {
        for (String env : List.of("dev", "staging", "prod")) {
            Map<String, String> context = env.equals("prod") ? Map.of("env", env, "customDomains", "false")
                    : Map.of("env", env);
            Synth synth = synthApp(context);
            boolean demo = env.equals("dev");
            // One BucketDeployment copies the placeholder images (the web app has two more).
            synth.template().resourceCountIs("Custom::CDKBucketDeployment", demo ? 3 : 2);
            String templates = new ObjectMapper().writeValueAsString(synth.template().toJSON());
            // The seed rows (including the nested credit objects) are written by AwsCustomResources.
            long seeds = resources(synth.template(), "Custom::AWS").values().stream()
                    .filter(body -> body.toString().contains("FeaturedCosplay")).count();
            assertEquals(demo ? 1 : 0, seeds, env);
            if (demo) {
                assertTrue(templates.contains("Captain Marigold"));
                assertTrue(templates.replace("\\\"", "\"").contains("\"cosplayer\":{\"M\":{"),
                        "nested cosplayer credit is stored as a DynamoDB map");
            } else {
                assertFalse(templates.contains("Captain Marigold"), env);
            }
        }
    }

    @Test
    void searchIsAPythonArm64FunctionThatOnlyReadsTheContentTables() {
        Template template = synth(Map.of("env", "dev"));
        template.hasResourceProperties("AWS::Lambda::Function", Map.of(
                "FunctionName", "cosplayresources-dev-Search",
                "Runtime", "python3.13",
                "Handler", "handler.handler",
                "Architectures", List.of("arm64"),
                "Environment", Match.objectLike(Map.of("Variables", Match.objectLike(Map.of(
                        "TIP_TABLE", Match.anyValue(), "STORE_TABLE", Match.anyValue(), "NEWS_TABLE", Match.anyValue(),
                        "PROFILE_TABLE", Match.anyValue(), "TIP_TAG_TABLE", Match.anyValue(),
                        "STORE_TAG_TABLE", Match.anyValue(), "RATE_LIMIT_TABLE", Match.anyValue(),
                        "SENTRY_ENABLED", "false"))))));
        // Counters expire on their own.
        String counters = new ObjectMapper().valueToTree(resources(template, "AWS::DynamoDB::GlobalTable")).toString();
        assertTrue(counters.contains("\"AttributeName\":\"expiresAt\""), "TTL attribute");

        String policy = rolePolicies(template, "SearchFunctionServiceRole");
        assertTrue(policy.contains("dynamodb:Scan"), "reads the content tables");
        assertTrue(policy.contains("dynamodb:UpdateItem"), "counts searches");
        assertFalse(policy.contains("dynamodb:PutItem") || policy.contains("dynamodb:DeleteItem"),
                "never writes content: " + policy);
        assertFalse(policy.contains("s3:") || policy.contains("cognito-idp"), policy);
        // The Quarkus functions do not get it, and it is no SnapStart/Java function.
        assertFalse(rolePolicies(template, "ApiServiceRole").contains("SearchRateLimit"));
    }

    @Test
    void apiAccessLogsHoldRoutesAndStatusesButNoClientData() {
        Template template = synth(Map.of("env", "dev"));
        template.hasResourceProperties("AWS::ApiGatewayV2::Stage", Map.of(
                "AccessLogSettings", Match.objectLike(Map.of("DestinationArn", Match.anyValue(),
                        "Format", Match.stringLikeRegexp("routeKey")))));
        String format = String.valueOf(properties(resources(template, "AWS::ApiGatewayV2::Stage").values().iterator()
                .next()).get("AccessLogSettings"));
        for (String personal : List.of("sourceIp", "authorization", "queryString", "requestBody", "claims")) {
            assertFalse(format.contains(personal), personal);
        }
        template.hasResourceProperties("AWS::Logs::LogGroup", Map.of("RetentionInDays", 7,
                "LogGroupName", Match.absent()));
    }
}
