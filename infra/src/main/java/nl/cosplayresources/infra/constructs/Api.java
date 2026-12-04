package nl.cosplayresources.infra.constructs;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.JsonFiles;
import nl.cosplayresources.infra.Settings;
import nl.cosplayresources.infra.constructs.JavaFunction.JavaFunctionProps;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.aws_apigatewayv2_authorizers.HttpUserPoolAuthorizer;
import software.amazon.awscdk.aws_apigatewayv2_integrations.HttpLambdaIntegration;
import software.amazon.awscdk.services.apigatewayv2.AddRoutesOptions;
import software.amazon.awscdk.services.apigatewayv2.CfnStage;
import software.amazon.awscdk.services.apigatewayv2.CorsHttpMethod;
import software.amazon.awscdk.services.apigatewayv2.CorsPreflightOptions;
import software.amazon.awscdk.services.apigatewayv2.HttpApi;
import software.amazon.awscdk.services.apigatewayv2.HttpMethod;
import software.amazon.awscdk.services.apigatewayv2.IHttpRouteAuthorizer;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.constructs.Construct;

/**
 * The REST API (parity section 2): an HTTP API with a Cognito JWT authorizer in front of two functions built from
 * the same Quarkus package.
 *
 * <ul>
 *   <li>{@code Api}: model CRUD, storage URLs and data-only operations (including the featured cleanup). Data,
 *       bucket and CDN access, no Cognito.</li>
 *   <li>{@code Account}: {@code /api/account/*}. The only role allowed to administer Cognito users and send email;
 *       it may also write {@code profile-pics/*} (social-login avatar import).</li>
 *   <li>{@code Search}: the Python function of {@link Search}, on {@code GET /api/search} (guests) and
 *       {@code GET /api/search/member} (signed in). A JWT authorizer cannot be optional on an HTTP API, so the
 *       frontend picks the route by whether the user is signed in.</li>
 * </ul>
 *
 * Writes always need a token. Reads are public (they replace Amplify's public API key) unless
 * {@code backend/api-routes.json} lists them.
 */
public class Api extends Construct {

    /**
     * @param settings    deployment settings (CORS origins, app URL)
     * @param defaults    shared Lambda settings
     * @param apiCode     the {@code api} package
     * @param routesFile  path of {@code backend/api-routes.json}
     * @param data        tables the API reads and writes
     * @param assets      bucket for presigned uploads and deletes
     * @param auth        user pool for the authorizer and the account function
     * @param screenshots function the API invokes for retakes
     * @param search      function behind the two search routes
     */
    public record ApiProps(Settings settings, LambdaDefaults defaults, Code apiCode, String routesFile, Data data,
            Assets assets, Auth auth, StoreScreenshots screenshots, Search search) {
    }

    /** Public search for guests; {@code /member} is the same function behind the authorizer. */
    static final String SEARCH_PATH = "/api/search";

    private final HttpApi httpApi;

    public Api(Construct scope, String id, ApiProps props) {
        super(scope, id);
        Settings settings = props.settings();
        Auth auth = props.auth();

        Map<String, String> apiEnv = new LinkedHashMap<>(props.data().tableEnvironment());
        apiEnv.put("BUCKET_NAME", props.assets().bucketName());
        apiEnv.put("SCREENSHOT_FUNCTION", props.screenshots().functionName());
        apiEnv.put("CDN_DISTRIBUTION_ID", props.assets().cdnDistributionId());
        JavaFunction apiFunction = new JavaFunction(this, "Api",
                JavaFunctionProps.of(props.defaults(), props.apiCode(), null).withEnvironment(apiEnv));
        props.data().grantReadWriteData(apiFunction);
        props.assets().grantUpload(apiFunction, "*");
        props.assets().grantDelete(apiFunction);
        // Removing a featured entry lists its objects (featured/ only) and invalidates the CDN.
        props.assets().grantFeatured(apiFunction);
        props.assets().grantInvalidate(apiFunction);
        props.screenshots().grantInvoke(apiFunction);

        JavaFunction accountFunction = new JavaFunction(this, "Account",
                JavaFunctionProps.of(props.defaults(), props.apiCode(), null).withEnvironment(Map.of(
                        "USER_POOL_ID", auth.userPool().getUserPoolId(),
                        "USER_POOL_CLIENT_ID", auth.client().getUserPoolClientId(),
                        "APP_BASE_URL", settings.appBaseUrl(),
                        "BUCKET_NAME", props.assets().bucketName())));
        // Server-side import of the social-login avatar writes only below profile-pics/.
        props.assets().grantUpload(accountFunction, "profile-pics/*");
        auth.grantUserAdministration(accountFunction,
                "cognito-idp:ListUsers", "cognito-idp:ListUsersInGroup", "cognito-idp:AdminGetUser",
                "cognito-idp:AdminCreateUser", "cognito-idp:AdminDeleteUser", "cognito-idp:AdminInitiateAuth",
                "cognito-idp:AdminLinkProviderForUser", "cognito-idp:AdminSetUserPassword",
                "cognito-idp:AdminUpdateUserAttributes", "cognito-idp:AdminAddUserToGroup",
                "cognito-idp:AdminRemoveUserFromGroup", "cognito-idp:AdminListGroupsForUser");
        accountFunction.addToRolePolicy(PolicyStatement.Builder.create()
                .effect(Effect.ALLOW)
                .actions(List.of("ses:SendEmail", "ses:SendRawEmail"))
                .resources(List.of("arn:aws:ses:eu-central-1:" + Stack.of(this).getAccount() + ":identity/"
                        + Settings.SES_FROM))
                .build());

        httpApi = HttpApi.Builder.create(this, "HttpApi")
                .apiName(settings.resourceName("api"))
                // With CORS configured here API Gateway answers preflight requests itself. No route uses ANY,
                // so an OPTIONS request never reaches the JWT authorizer.
                .corsPreflight(CorsPreflightOptions.builder()
                        .allowOrigins(settings.origins())
                        .allowMethods(List.of(CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.PATCH,
                                CorsHttpMethod.DELETE, CorsHttpMethod.OPTIONS))
                        .allowHeaders(List.of("authorization", "content-type"))
                        .maxAge(Duration.hours(1))
                        .build())
                .build();

        enableAccessLogs();

        // Tokens are validated here; the functions only read the resulting claims (sub, username, groups).
        HttpUserPoolAuthorizer jwt = HttpUserPoolAuthorizer.Builder.create("CognitoJwt", auth.userPool())
                .userPoolClients(List.of(auth.client()))
                .build();
        HttpLambdaIntegration apiIntegration = new HttpLambdaIntegration("ApiIntegration", apiFunction.live());
        HttpLambdaIntegration accountIntegration = new HttpLambdaIntegration("AccountIntegration",
                accountFunction.live());

        JsonNode routes = JsonFiles.read(props.routesFile());
        String accountPrefix = routes.get("accountPrefix").asText();
        List<HttpMethod> writes = List.of(HttpMethod.POST, HttpMethod.PATCH, HttpMethod.DELETE);

        route("/api/{proxy+}", writes, apiIntegration, jwt);
        route("/api/{proxy+}", List.of(HttpMethod.GET), apiIntegration, null);
        for (JsonNode node : routes.get("authenticatedGetPrefixes")) {
            String prefix = node.asText();
            if (prefix.equals(accountPrefix)) continue;
            route(prefix, List.of(HttpMethod.GET), apiIntegration, jwt);
            route(prefix + "/{proxy+}", List.of(HttpMethod.GET), apiIntegration, jwt);
        }

        // More specific than /api/{proxy+}, so they win over the Quarkus catch-all.
        HttpLambdaIntegration searchIntegration = new HttpLambdaIntegration("SearchIntegration",
                props.search().function());
        route(SEARCH_PATH, List.of(HttpMethod.GET), searchIntegration, null);
        route(SEARCH_PATH + "/member", List.of(HttpMethod.GET), searchIntegration, jwt);

        List<HttpMethod> all = new ArrayList<>(writes);
        all.add(HttpMethod.GET);
        route(accountPrefix + "/{proxy+}", all, accountIntegration, jwt);
        for (JsonNode node : routes.get("publicGetRoutes")) {
            route(node.asText(), List.of(HttpMethod.GET), accountIntegration, null);
        }
    }

    /**
     * Access log of the HTTP API in CloudWatch (one week), the counterpart of the AppSync logging main switched on: it
     * shows which route answered what, and why the authorizer or an integration refused a call. Deliberately without
     * client IPs, tokens, query strings or bodies (AppSync's verbose mode logged user data; this does not).
     */
    private void enableAccessLogs() {
        LogGroup logs = LogGroup.Builder.create(this, "AccessLogs")
                .retention(RetentionDays.ONE_WEEK)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        CfnStage stage = (CfnStage) httpApi.getDefaultStage().getNode().getDefaultChild();
        stage.setAccessLogSettings(CfnStage.AccessLogSettingsProperty.builder()
                .destinationArn(logs.getLogGroupArn())
                .format("{\"requestId\":\"$context.requestId\",\"routeKey\":\"$context.routeKey\","
                        + "\"status\":\"$context.status\",\"latencyMs\":\"$context.responseLatency\","
                        + "\"integrationStatus\":\"$context.integrationStatus\","
                        + "\"integrationError\":\"$context.integrationErrorMessage\","
                        + "\"authorizerError\":\"$context.authorizer.error\","
                        + "\"error\":\"$context.error.messageString\"}")
                .build());
    }

    private void route(String path, List<HttpMethod> methods, HttpLambdaIntegration integration,
            IHttpRouteAuthorizer authorizer) {
        AddRoutesOptions.Builder options = AddRoutesOptions.builder().path(path).methods(methods)
                .integration(integration);
        if (authorizer != null) options.authorizer(authorizer);
        httpApi.addRoutes(options.build());
    }

    /** Base URL, e.g. {@code https://abc123.execute-api.eu-central-1.amazonaws.com}. */
    public String url() {
        return httpApi.getApiEndpoint();
    }
}
