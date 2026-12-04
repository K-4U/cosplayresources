package nl.cosplayresources.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.security.AccessPolicy;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.storage.StorageRules;
import org.junit.jupiter.api.Test;

/** The authorization matrix from docs/migration/parity-checklist.md, one assertion per rule. */
class AuthorizationTest {
    static final Caller ANON = Caller.ANONYMOUS;
    static final Caller ALICE = Caller.of("sub-alice", "alice", "User");
    static final Caller BOB = Caller.of("sub-bob", "bob", "User");
    static final Caller MOD = Caller.of("sub-mod", "mod", "User", "Moderator");
    static final Caller ADMIN = Caller.of("sub-admin", "admin", "User", "Admin");
    static final Map<String, Object> ALICES = Map.of("owner", "sub-alice");

    @Test
    void registryHasAllSeventeenModels() {
        assertEquals(17, Models.ALL.size());
        assertEquals(17, Models.ALL.stream().map(ModelDef::path).collect(Collectors.toSet()).size());
        assertEquals("TABLE_STORE_TAG_CATEGORY", Models.STORE_TAG_CATEGORY.tableEnvVar());
        assertEquals(Map.of("entityType", "byEntityType", "actorId", "byActorId", "entityId", "byEntityId",
                "targetUserId", "byTargetUserId"), Models.AUDIT_LOG.indexes());
        assertEquals(List.of("userId", "moduleKey"), Models.MODULE_SETTINGS.keyFields());
        assertEquals(List.of("entityType", "entityId"), Models.DRAFT.keyFields());
        assertEquals(List.of("id"), Models.STORE.keyFields());
    }

    /** API Gateway only attaches claims on routes with the authorizer, so the two lists must agree. */
    @Test
    void apiGatewayRouteTableMatchesModelRules() throws Exception {
        JsonNode routes = new ObjectMapper().readTree(Path.of("..", "api-routes.json").toFile());
        Set<String> authenticated = new LinkedHashSet<>();
        routes.get("authenticatedGetPrefixes").forEach(n -> authenticated.add(n.asText()));
        for (ModelDef def : Models.ALL) {
            assertEquals(!def.isPublicRead(), authenticated.contains("/api/" + def.path()),
                    def.name() + ": publicRead and api-routes.json disagree");
        }
        assertTrue(authenticated.contains("/api/ops"));
        assertTrue(authenticated.contains("/api/account"));
    }

    @Test
    void publicReadModels() {
        for (ModelDef def : List.of(Models.PROFILE, Models.STORE_TAG, Models.STORE_TAG_CATEGORY, Models.TIP_TAG,
                Models.TIP_TAG_CATEGORY, Models.STORE, Models.TIP, Models.NEWS_ITEM, Models.COMMENT, Models.VOTE,
                Models.MATERIAL_MAPPING, Models.FEATURED_COSPLAY)) {
            assertTrue(AccessPolicy.canReadAll(def, ANON), def.name());
        }
        for (ModelDef def : List.of(Models.MODULE_SETTINGS, Models.DRAFT, Models.TIP_FAVOURITE, Models.STORE_FAVOURITE,
                Models.AUDIT_LOG)) {
            assertFalse(AccessPolicy.canList(def, ANON), def.name());
        }
    }

    @Test
    void ownerModels() {
        for (ModelDef def : List.of(Models.PROFILE, Models.MODULE_SETTINGS, Models.DRAFT, Models.STORE, Models.TIP,
                Models.COMMENT, Models.VOTE, Models.TIP_FAVOURITE, Models.STORE_FAVOURITE)) {
            assertFalse(AccessPolicy.canCreate(def, ANON), def.name());
            assertTrue(AccessPolicy.canCreate(def, ALICE), def.name());
            assertTrue(AccessPolicy.canModify(def, ALICE, ALICES), def.name());
            assertFalse(AccessPolicy.canModify(def, BOB, ALICES), def.name());
            assertFalse(AccessPolicy.canActForOthers(def, ALICE), def.name());
            // ModuleSettings is owner-only on purpose: its Amplify rules had no Admin group.
            assertEquals(def != Models.MODULE_SETTINGS, AccessPolicy.canModify(def, ADMIN, ALICES), def.name());
        }
    }

    @Test
    void moduleSettingsHaveNoAdminRule() {
        ModelDef def = Models.MODULE_SETTINGS;
        assertFalse(def.hasAdminAccess());
        assertFalse(AccessPolicy.canReadAll(def, ADMIN));
        assertFalse(AccessPolicy.canActForOthers(def, ADMIN));
        assertFalse(AccessPolicy.canRead(def, ADMIN, ALICES));
        assertTrue(AccessPolicy.canList(def, ADMIN));
        assertTrue(AccessPolicy.canRead(def, ALICE, ALICES));
    }

    /** Draft: owner (the author of the entity), Moderator and Admin write everything, nobody reads without a token. */
    @Test
    void draftsAreForTheAuthorModeratorsAndAdminsOnly() {
        ModelDef def = Models.DRAFT;
        assertFalse(AccessPolicy.canReadAll(def, ANON));
        assertFalse(AccessPolicy.canList(def, ANON));
        assertFalse(AccessPolicy.canReadAll(def, ALICE));
        assertTrue(AccessPolicy.canRead(def, ALICE, ALICES));
        assertFalse(AccessPolicy.canRead(def, BOB, ALICES));
        assertTrue(AccessPolicy.canReadAll(def, MOD));
        assertTrue(AccessPolicy.canReadAll(def, ADMIN));
        assertTrue(AccessPolicy.canModify(def, MOD, ALICES));
        assertTrue(AccessPolicy.canActForOthers(def, MOD));
        assertTrue(AccessPolicy.canActForOthers(def, ADMIN));
    }

    /** Comment: raw delete disabled, deleted/owner read-only for every client (the soft-delete operation writes them). */
    @Test
    void commentsAreOnlyDeletedThroughTheSoftDeleteOperation() {
        assertTrue(Models.COMMENT.isDeleteDisabled());
        assertEquals(Set.of("deleted", "owner"), Models.COMMENT.readOnly());
        assertTrue(Models.COMMENT.hasAdminAccess());
    }

    @Test
    void moderatorsMayEditContentButNotPersonalData() {
        for (ModelDef def : List.of(Models.STORE, Models.TIP, Models.COMMENT, Models.NEWS_ITEM)) {
            assertTrue(AccessPolicy.canModify(def, MOD, ALICES), def.name());
            assertTrue(AccessPolicy.canCreate(def, MOD), def.name());
        }
        for (ModelDef def : List.of(Models.PROFILE, Models.MODULE_SETTINGS, Models.VOTE, Models.TIP_FAVOURITE,
                Models.STORE_FAVOURITE)) {
            assertFalse(AccessPolicy.canModify(def, MOD, ALICES), def.name());
        }
    }

    @Test
    void adminOnlyModels() {
        for (ModelDef def : List.of(Models.STORE_TAG_CATEGORY, Models.TIP_TAG_CATEGORY, Models.MATERIAL_MAPPING,
                Models.AUDIT_LOG)) {
            assertFalse(AccessPolicy.canCreate(def, ALICE), def.name());
            assertFalse(AccessPolicy.canCreate(def, MOD), def.name());
            assertFalse(AccessPolicy.canModify(def, MOD, Map.of()), def.name());
            assertTrue(AccessPolicy.canCreate(def, ADMIN), def.name());
            assertTrue(AccessPolicy.canModify(def, ADMIN, Map.of()), def.name());
        }
    }

    @Test
    void anySignedInUserMayCreateTagsButOnlyAdminsModifyThem() {
        for (ModelDef def : List.of(Models.STORE_TAG, Models.TIP_TAG)) {
            assertFalse(AccessPolicy.canCreate(def, ANON), def.name());
            assertTrue(AccessPolicy.canCreate(def, ALICE), def.name());
            assertTrue(AccessPolicy.canCreate(def, MOD), def.name());
            assertFalse(AccessPolicy.canModify(def, ALICE, Map.of()), def.name());
            assertFalse(AccessPolicy.canModify(def, MOD, Map.of()), def.name());
            assertTrue(AccessPolicy.canCreate(def, ADMIN), def.name());
            assertTrue(AccessPolicy.canModify(def, ADMIN, Map.of()), def.name());
        }
    }

    @Test
    void newsItemsHaveNoOwnerRule() {
        assertFalse(AccessPolicy.canCreate(Models.NEWS_ITEM, ALICE));
        assertFalse(AccessPolicy.canModify(Models.NEWS_ITEM, ALICE, ALICES));
    }

    @Test
    void auditLogIsReadableByModeratorsAndAdminsOnly() {
        assertFalse(AccessPolicy.canList(Models.AUDIT_LOG, ALICE));
        assertTrue(AccessPolicy.canReadAll(Models.AUDIT_LOG, MOD));
        assertTrue(AccessPolicy.canReadAll(Models.AUDIT_LOG, ADMIN));
    }

    @Test
    void favouritesAndSettingsAreOnlyVisibleToTheirOwner() {
        for (ModelDef def : List.of(Models.TIP_FAVOURITE, Models.STORE_FAVOURITE, Models.MODULE_SETTINGS)) {
            assertTrue(AccessPolicy.canList(def, ALICE), def.name());
            assertFalse(AccessPolicy.canReadAll(def, ALICE), def.name());
            assertFalse(AccessPolicy.canReadAll(def, MOD), def.name());
            assertTrue(AccessPolicy.canRead(def, ALICE, ALICES), def.name());
            assertFalse(AccessPolicy.canRead(def, BOB, ALICES), def.name());
            assertEquals(def != Models.MODULE_SETTINGS, AccessPolicy.canReadAll(def, ADMIN), def.name());
        }
    }

    @Test
    void callerParsesGroupClaimVariantsAndLegacyOwners() {
        assertEquals(Set.of("Admin", "User"), Caller.parseGroups("[Admin User]"));
        assertEquals(Set.of("Admin", "User"), Caller.parseGroups("[\"Admin\",\"User\"]"));
        assertEquals(Set.of("Admin", "User"), Caller.parseGroups("Admin,User"));
        assertEquals(Set.of(), Caller.parseGroups(null));

        Caller caller = Caller.fromClaims(Map.of("sub", "s1", "username", "alice", "cognito:groups", "[Moderator]"));
        assertTrue(caller.isModerator());
        assertFalse(caller.isAdmin());
        assertEquals("alice", caller.username());
        assertTrue(caller.owns("s1"));
        assertTrue(caller.owns("s1::alice"));
        assertFalse(caller.owns("s10"));
        assertFalse(Caller.fromClaims(Map.of()).authenticated());
        assertFalse(Caller.fromClaims(null).authenticated());
    }

    @Test
    void storageRules() {
        assertTrue(StorageRules.canWrite(ALICE, "public/tips/images/a.png"));
        assertTrue(StorageRules.canWrite(ALICE, "profile-pics/sub-alice/me.png"));
        assertFalse(StorageRules.canWrite(BOB, "profile-pics/sub-alice/me.png"));
        assertTrue(StorageRules.canWrite(ADMIN, "profile-pics/sub-alice/me.png"));
        assertFalse(StorageRules.canWrite(ALICE, "screenshots/x.jpg"));
        assertTrue(StorageRules.canWrite(ADMIN, "screenshots/x.jpg"));
        assertFalse(StorageRules.canWrite(ANON, "public/a.png"));
        assertFalse(StorageRules.canWrite(ALICE, "other/a.png"));
        assertFalse(StorageRules.canWrite(ALICE, "public/../screenshots/a.png"));
        assertFalse(StorageRules.canWrite(ALICE, "/public/a.png"));
        assertFalse(StorageRules.canDelete(ALICE, "public/tips/images/a.png"));
        assertFalse(StorageRules.canDelete(MOD, "public/tips/images/a.png"));
        assertTrue(StorageRules.canDelete(ADMIN, "public/tips/images/a.png"));
        assertFalse(StorageRules.canDelete(ADMIN, "other/a.png"));

        // Featured photos: staff upload originals; variants are written by the resize Lambda only.
        assertTrue(StorageRules.canWrite(MOD, "featured/originals/id-1/v1.jpg"));
        assertTrue(StorageRules.canWrite(ADMIN, "featured/originals/id-1/v1.jpg"));
        assertFalse(StorageRules.canWrite(ALICE, "featured/originals/id-1/v1.jpg"));
        assertFalse(StorageRules.canWrite(ANON, "featured/originals/id-1/v1.jpg"));
        assertFalse(StorageRules.canWrite(ADMIN, "featured/resized/960/id-1/v1.webp"));
        assertFalse(StorageRules.canWrite(MOD, "featured/resized/960/id-1/v1.webp"));
        assertFalse(StorageRules.canDelete(ADMIN, "featured/originals/id-1/v1.jpg"));
    }
}
