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
        template.resourceCountIs("AWS::DynamoDB::GlobalTable", 15);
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
            resources(template, type).forEach((id, body) -> assertEquals("Retain", body.get("DeletionPolicy"), id));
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
        assertEquals(2, integrations.size());
        integrations.forEach((id, body) -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> uri = (Map<String, Object>) properties(body).get("IntegrationUri");
            assertTrue(aliasIds.contains(String.valueOf(uri.get("Ref"))), id + " " + uri);
        });
    }

    @Test
    void webAppIsDeployedWithRuntimeConfigAndCacheHeaders() {
        Template template = synth(Map.of("env", "dev"));
        template.resourceCountIs("Custom::CDKBucketDeployment", 2);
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
                "cdnDomain", "turnstileSiteKey", "maintenance")), keys);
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
}
