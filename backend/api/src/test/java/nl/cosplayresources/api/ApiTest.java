package nl.cosplayresources.api;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import io.quarkus.test.InjectMock;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import io.vertx.ext.web.RoutingContext;
import java.util.Map;
import nl.cosplayresources.backend.account.UserAdminService;
import nl.cosplayresources.backend.security.Caller;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * End-to-end checks of the HTTP layer: routing, JSON shapes, status codes and that every route consults the caller.
 * The caller is injected through a mocked {@link CallerResolver} driven by test headers; production code has no
 * such header.
 */
@QuarkusTest
class ApiTest {
    @InjectMock
    CallerResolver callers;
    @InjectMock
    UserAdminService users;

    @BeforeEach
    void callerFromHeaders() {
        when(callers.resolve(any())).thenAnswer(invocation -> {
            RoutingContext context = invocation.getArgument(0);
            String sub = context.request().getHeader("X-Test-Sub");
            if (sub == null) return Caller.ANONYMOUS;
            String groups = context.request().getHeader("X-Test-Groups");
            return Caller.fromClaims(Map.of("sub", sub, "username", sub.replace("sub-", ""),
                    "cognito:groups", groups == null ? "" : groups));
        });
    }

    static RequestSpecification as(String sub, String groups) {
        RequestSpecification spec = given().contentType(ContentType.JSON);
        if (sub != null) spec = spec.header("X-Test-Sub", sub).header("X-Test-Groups", groups);
        return spec;
    }

    @Test
    void storeLifecycleOverHttp() {
        as(null, null).body(Map.of("name", "Shop")).post("/api/stores").then().statusCode(401)
                .body("message", notNullValue());

        String id = as("sub-alice", "[User]").body(Map.of("name", "Shop", "tagIds", new String[] {"t1"}))
                .post("/api/stores").then().statusCode(201)
                .body("owner", equalTo("sub-alice")).body("$", hasKey("deletedAt")).body("deletedAt", nullValue())
                .extract().path("id");

        as(null, null).get("/api/stores/" + id).then().statusCode(200).body("name", equalTo("Shop"));
        as(null, null).queryParam("filter", "{\"tagIds\":{\"contains\":\"t1\"}}").get("/api/stores")
                .then().statusCode(200).body("items.id", hasItem(id)).body("$", hasKey("nextToken"));
        as(null, null).queryParam("filter", "not-json").get("/api/stores").then().statusCode(400);

        as("sub-bob", "[User]").body(Map.of("name", "Hacked")).patch("/api/stores/" + id).then().statusCode(403);
        as("sub-mod", "[User Moderator]").body("{\"deletedAt\":\"2026-11-14T00:00:00.000Z\"}")
                .patch("/api/stores/" + id).then().statusCode(200).body("deletedAt", startsWith("2026-11-14"));
        as("sub-alice", "[User]").body("{\"deletedAt\":null}").patch("/api/stores/" + id)
                .then().statusCode(200).body("deletedAt", nullValue());
        as("sub-alice", "[User]").body(Map.of("bogus", 1)).patch("/api/stores/" + id).then().statusCode(400);

        as("sub-bob", "[User]").delete("/api/stores/" + id).then().statusCode(403);
        as("sub-alice", "[User]").delete("/api/stores/" + id).then().statusCode(200).body("id", equalTo(id));
        as(null, null).get("/api/stores/" + id).then().statusCode(404);
    }

    @Test
    void privateModelsNeedTheirOwner() {
        as(null, null).get("/api/tip-favourites").then().statusCode(401);
        as(null, null).get("/api/audit-logs").then().statusCode(401);
        as("sub-alice", "[User]").get("/api/audit-logs").then().statusCode(403);
        as("sub-mod", "[Moderator]").get("/api/audit-logs").then().statusCode(200);

        as("sub-carol", "[User]").body(Map.of("tipId", "t1")).post("/api/tip-favourites").then().statusCode(201);
        as("sub-carol", "[User]").get("/api/tip-favourites").then().statusCode(200).body("items", hasSize(1));
        as("sub-dave", "[User]").get("/api/tip-favourites").then().statusCode(200).body("items", hasSize(0));

        // Composite key: /api/module-settings/<userId>/<moduleKey>. Not even an Admin reaches somebody else's row.
        as("sub-carol", "[User]").body(Map.of("userId", "sub-carol", "moduleKey", "Users", "values", "{\"a\":1}"))
                .post("/api/module-settings").then().statusCode(201).body("owner", equalTo("sub-carol"));
        as(null, null).get("/api/module-settings/sub-carol/Users").then().statusCode(401);
        as("sub-dave", "[User]").get("/api/module-settings/sub-carol/Users").then().statusCode(403);
        as("sub-admin", "[Admin]").get("/api/module-settings/sub-carol/Users").then().statusCode(403);
        as("sub-carol", "[User]").get("/api/module-settings/sub-carol/Users").then().statusCode(200)
                .body("values", equalTo("{\"a\":1}"));
        as("sub-carol", "[User]").get("/api/module-settings/sub-carol").then().statusCode(404);
        as("sub-carol", "[User]").body("{\"values\":\"{}\"}").patch("/api/module-settings/sub-carol/Users")
                .then().statusCode(200).body("values", equalTo("{}"));
        as("sub-carol", "[User]").delete("/api/module-settings/sub-carol/Users").then().statusCode(200);
        as("sub-carol", "[User]").get("/api/module-settings/sub-carol/Users").then().statusCode(404);

        // Drafts have no public read either.
        as(null, null).get("/api/drafts").then().statusCode(401);
        as("sub-carol", "[User]").body(Map.of("entityType", "Tip", "entityId", "tip-9", "payload", "{}", "isNew", true))
                .post("/api/drafts").then().statusCode(201).body("owner", equalTo("sub-carol"));
        as("sub-dave", "[User]").get("/api/drafts/Tip/tip-9").then().statusCode(403);
        as("sub-mod", "[Moderator]").get("/api/drafts/Tip/tip-9").then().statusCode(200);
        as("sub-dave", "[User]").get("/api/drafts").then().statusCode(200).body("items", hasSize(0));
        as("sub-carol", "[User]").delete("/api/drafts/Tip/tip-9").then().statusCode(200);
    }

    @Test
    void commentsAreDeletedThroughTheSoftDeleteOperationOnly() {
        String id = as("sub-alice", "[User]").body(Map.of("content", "hello", "tipId", "t1")).post("/api/comments")
                .then().statusCode(201).body("owner", equalTo("sub-alice")).extract().path("id");
        // owner and deleted are read-only for every client, the raw delete does not exist.
        as("sub-alice", "[User]").body(Map.of("content", "x", "owner", "sub-alice")).post("/api/comments")
                .then().statusCode(403);
        as("sub-alice", "[User]").body("{\"deleted\":true}").patch("/api/comments/" + id).then().statusCode(403);
        as("sub-alice", "[User]").delete("/api/comments/" + id).then().statusCode(405);

        Map<String, Object> request = Map.of("id", id, "reason", "spam");
        as(null, null).body(request).post("/api/ops/soft-delete-comment").then().statusCode(401);
        as("sub-bob", "[User]").body(request).post("/api/ops/soft-delete-comment").then().statusCode(403);
        as("sub-mod", "[Moderator]").body(Map.of("id", "nope")).post("/api/ops/soft-delete-comment")
                .then().statusCode(404);
        as("sub-mod", "[Moderator]").body(request).post("/api/ops/soft-delete-comment").then().statusCode(200)
                .body(equalTo("true"));
        // Anonymised in place, audited with the original text and the reason.
        as(null, null).get("/api/comments/" + id).then().statusCode(200).body("deleted", equalTo(true))
                .body("content", equalTo("")).body("owner", nullValue());
        as("sub-admin", "[Admin]").queryParam("filter", "{\"entityId\":{\"eq\":\"" + id + "\"}}")
                .get("/api/audit-logs").then().statusCode(200).body("items", hasSize(1))
                .body("items[0].action", equalTo("soft_delete")).body("items[0].oldValue", equalTo("hello"))
                .body("items[0].targetUserId", equalTo("sub-alice")).body("items[0].actorId", equalTo("sub-mod"))
                .body("items[0].reason", equalTo("spam")).body("items[0].entityPath", equalTo("/tips/t1#comment-" + id));
        // Deleting again is a no-op: still one audit row.
        as("sub-alice", "[User]").body(Map.of("id", id)).post("/api/ops/soft-delete-comment").then().statusCode(200);
        as("sub-admin", "[Admin]").queryParam("filter", "{\"entityId\":{\"eq\":\"" + id + "\"}}")
                .get("/api/audit-logs").then().statusCode(200).body("items", hasSize(1));
    }

    @Test
    void anyoneSignedInMayAddTagsButOnlyAdminsEditThemAndUnknownModelsAre404() {
        Map<String, Object> tag = Map.of("id", "storetag-foam", "name", "Foam", "slug", "foam");
        as(null, null).body(tag).post("/api/store-tags").then().statusCode(401);
        as("sub-alice", "[User]").body(tag).post("/api/store-tags").then().statusCode(201);
        as("sub-alice", "[User]").body(Map.of("name", "Other")).patch("/api/store-tags/storetag-foam").then().statusCode(403);
        as("sub-alice", "[User]").delete("/api/store-tags/storetag-foam").then().statusCode(403);
        as("sub-alice", "[User]").body(Map.of("name", "Tip foam", "slug", "tip-foam")).post("/api/tip-tags")
                .then().statusCode(201);
        as("sub-mod", "[Moderator]").body(Map.of("name", "Cat", "slug", "cat")).post("/api/store-tag-categories")
                .then().statusCode(403);
        as("sub-admin", "[Admin]").body(Map.of("name", "Cat", "slug", "cat")).post("/api/store-tag-categories")
                .then().statusCode(201);
        as("sub-admin", "[Admin]").body(Map.of("name", "Renamed")).patch("/api/store-tags/storetag-foam").then().statusCode(200);
        as(null, null).get("/api/store-tags").then().statusCode(200);
        as(null, null).get("/api/nonsense").then().statusCode(404);
    }

    @Test
    void customOperationsEnforceTheirRules() {
        as(null, null).queryParam("url", "https://example.org").get("/api/ops/url-metadata").then().statusCode(401);
        as("sub-alice", "[User]").get("/api/ops/url-metadata").then().statusCode(400);
        as("sub-alice", "[User]").queryParam("url", "ftp://example.org").get("/api/ops/url-metadata")
                .then().statusCode(204);

        Map<String, Object> event = Map.of("entityType", "Store", "entityId", "s1", "action", "update");
        as(null, null).body(event).post("/api/ops/log-audit-event").then().statusCode(401);
        as("sub-alice", "[User]").body(event).post("/api/ops/log-audit-event").then().statusCode(200)
                .body(equalTo("true"));
        as("sub-admin", "[Admin]").queryParam("filter", "{\"entityId\":{\"eq\":\"s1\"}}").get("/api/audit-logs")
                .then().statusCode(200).body("items.actorId", hasItem("sub-alice"));

        // A store that does not exist is an error the moderator sees (it used to answer false).
        Map<String, Object> retake = Map.of("storeId", "does-not-exist");
        as("sub-alice", "[User]").body(retake).post("/api/ops/retake-store-screenshot").then().statusCode(403);
        as("sub-mod", "[Moderator]").body(retake).post("/api/ops/retake-store-screenshot").then().statusCode(404);
        String noUrl = as("sub-alice", "[User]").body(Map.of("name", "No URL")).post("/api/stores").then()
                .statusCode(201).extract().path("id");
        as("sub-mod", "[Moderator]").body(Map.of("storeId", noUrl)).post("/api/ops/retake-store-screenshot")
                .then().statusCode(400);
    }

    @Test
    void featuredCosplayLifecycleAndCleanup() {
        Map<String, Object> entry = Map.of("altText", "Photo", "sortOrder", 0, "cosplayer", Map.of("name", "Sakura"));
        as(null, null).body(entry).post("/api/featured-cosplays").then().statusCode(401);
        as("sub-alice", "[User]").body(entry).post("/api/featured-cosplays").then().statusCode(403);
        String id = as("sub-mod", "[Moderator]").body(entry).post("/api/featured-cosplays").then().statusCode(201)
                .body("active", equalTo(false)).body("cosplayer.name", equalTo("Sakura"))
                .body("$", hasKey("pendingUpload")).extract().path("id");

        as(null, null).get("/api/featured-cosplays/" + id).then().statusCode(200).body("altText", equalTo("Photo"));
        as(null, null).queryParam("filter", "{\"active\":{\"eq\":false}}").get("/api/featured-cosplays")
                .then().statusCode(200).body("items.id", hasItem(id));
        as("sub-mod", "[Moderator]").body("{\"cosplayer\":{\"name\":5}}").patch("/api/featured-cosplays/" + id)
                .then().statusCode(400);

        // The raw delete is disabled for everyone; removal goes through the cleanup operation.
        as("sub-admin", "[Admin]").delete("/api/featured-cosplays/" + id).then().statusCode(405);

        TestBeans.ASSETS.objects.addAll(java.util.List.of("featured/originals/" + id + "/v1.jpg",
                "featured/resized/480/" + id + "/v1.webp", "featured/originals/other/v1.jpg"));
        Map<String, Object> remove = Map.of("id", id);
        as(null, null).body(remove).post("/api/ops/remove-featured-cosplay").then().statusCode(401);
        as("sub-alice", "[User]").body(remove).post("/api/ops/remove-featured-cosplay").then().statusCode(403);
        as("sub-mod", "[Moderator]").body(Map.of("id", "../x")).post("/api/ops/remove-featured-cosplay")
                .then().statusCode(400);
        as("sub-mod", "[Moderator]").body(remove).post("/api/ops/remove-featured-cosplay").then().statusCode(200)
                .body(equalTo("true"));
        Assertions.assertEquals(java.util.List.of("featured/originals/other/v1.jpg"),
                java.util.List.copyOf(TestBeans.ASSETS.objects));
        Assertions.assertTrue(TestBeans.ASSETS.invalidations.contains("/featured/resized/480/" + id + "/*"));
        as(null, null).get("/api/featured-cosplays/" + id).then().statusCode(404);
    }

    @Test
    void accountRoutes() {
        when(users.checkAvailability("alice", null)).thenReturn(new UserAdminService.Availability(false, true));
        as(null, null).queryParam("username", "alice").get("/api/account/check-availability").then().statusCode(200)
                .body("usernameAvailable", equalTo(false)).body("emailAvailable", equalTo(true));

        Map<String, Object> request = Map.of("userId", "sub-bob", "groupName", "Moderator", "inGroup", true);
        when(users.setUserGroup("sub-bob", "Moderator", true)).thenReturn(true);
        as(null, null).body(request).post("/api/account/set-user-group").then().statusCode(401);
        as("sub-mod", "[Moderator]").body(request).post("/api/account/set-user-group").then().statusCode(403);
        as("sub-admin", "[Admin]").body(request).post("/api/account/set-user-group").then().statusCode(200)
                .body(equalTo("true"));

        for (String route : new String[] {"link-federated-account", "claim-native-username",
                "abandon-federated-signup", "begin-connect-provider", "link-additional-provider",
                "set-initial-password", "notify-password-changed", "import-provider-avatar"}) {
            as(null, null).body("{}").post("/api/account/" + route).then().statusCode(401);
        }
        as(null, null).get("/api/account/find-link-candidate").then().statusCode(401);
    }

    @Test
    void storageRoutes() {
        Map<String, Object> mine = Map.of("path", "profile-pics/sub-alice/a.png", "contentType", "image/png");
        as(null, null).body(mine).post("/api/storage/upload-url").then().statusCode(401);
        as("sub-bob", "[User]").body(mine).post("/api/storage/upload-url").then().statusCode(403);
        as("sub-alice", "[User]").body(Map.of("path", "../x")).post("/api/storage/upload-url").then().statusCode(400);
        as("sub-alice", "[User]").body(mine).post("/api/storage/upload-url").then().statusCode(200)
                .body("method", equalTo("PUT"))
                .body("url", startsWith("https://test-bucket.s3.eu-central-1.amazonaws.com/profile-pics/sub-alice/a.png?"))
                .body("headers.Content-Type", equalTo("image/png"));
        as("sub-alice", "[User]").queryParam("path", "public/tips/images/a.png").delete("/api/storage/object")
                .then().statusCode(403);

        // Featured originals: staff only. Variants are written by the resize Lambda, never through the API.
        Map<String, Object> original = Map.of("path", "featured/originals/entry-1/v1.jpg", "contentType", "image/jpeg");
        as("sub-alice", "[User]").body(original).post("/api/storage/upload-url").then().statusCode(403);
        as("sub-mod", "[Moderator]").body(original).post("/api/storage/upload-url").then().statusCode(200)
                .body("path", equalTo("featured/originals/entry-1/v1.jpg"));
        as("sub-admin", "[Admin]").body(Map.of("path", "featured/resized/960/entry-1/v1.webp"))
                .post("/api/storage/upload-url").then().statusCode(403);
    }

    @Test
    void claimsAreReadFromTheApiGatewayEvent() {
        APIGatewayV2HTTPEvent event = new APIGatewayV2HTTPEvent();
        Assertions.assertNull(CallerResolver.claims(event));
        var jwt = new APIGatewayV2HTTPEvent.RequestContext.Authorizer.JWT();
        jwt.setClaims(Map.of("sub", "s1", "username", "alice", "cognito:groups", "[Admin User]"));
        var authorizer = new APIGatewayV2HTTPEvent.RequestContext.Authorizer();
        authorizer.setJwt(jwt);
        var context = new APIGatewayV2HTTPEvent.RequestContext();
        context.setAuthorizer(authorizer);
        event.setRequestContext(context);
        Caller caller = Caller.fromClaims(CallerResolver.claims(event));
        Assertions.assertTrue(caller.isAdmin());
        Assertions.assertEquals("s1", caller.sub());
    }
}
