package nl.cosplayresources.backend;

import static nl.cosplayresources.backend.AuthorizationTest.ADMIN;
import static nl.cosplayresources.backend.AuthorizationTest.ALICE;
import static nl.cosplayresources.backend.AuthorizationTest.ANON;
import static nl.cosplayresources.backend.AuthorizationTest.MOD;
import static nl.cosplayresources.backend.CrudServiceTest.assertStatus;
import static nl.cosplayresources.backend.CrudServiceTest.map;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import nl.cosplayresources.backend.crud.CrudService;
import nl.cosplayresources.backend.featured.FeaturedAssets;
import nl.cosplayresources.backend.featured.FeaturedCleanup;
import nl.cosplayresources.backend.featured.FeaturedKeys;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.store.InMemoryItemStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** FeaturedCosplay: authorization, defaults, nested shapes, the disabled raw delete and the cleanup operation. */
class FeaturedTest {
    static final String TABLE = Models.FEATURED_COSPLAY.name();

    InMemoryItemStore store;
    CrudService crud;
    FakeAssets assets;
    FeaturedCleanup cleanup;

    /** S3 + CloudFront stand-in that records the order of operations. */
    static final class FakeAssets implements FeaturedAssets {
        final TreeMap<String, Boolean> objects = new TreeMap<>();
        final List<String> calls = new ArrayList<>();
        final InMemoryItemStore store;
        final String watchedId;
        boolean rowStillThereAtInvalidation;

        FakeAssets(InMemoryItemStore store, String watchedId) {
            this.store = store;
            this.watchedId = watchedId;
        }

        @Override
        public List<String> listKeys(String prefix) {
            return objects.keySet().stream().filter(k -> k.startsWith(prefix)).toList();
        }

        @Override
        public void deleteKeys(List<String> keys) {
            calls.add("delete:" + keys.size());
            keys.forEach(objects::remove);
        }

        @Override
        public void invalidate(List<String> paths) {
            calls.add("invalidate:" + String.join(",", paths));
            rowStillThereAtInvalidation = store.get(TABLE, "id", watchedId).isPresent();
        }
    }

    @BeforeEach
    void setUp() {
        store = new InMemoryItemStore();
        for (ModelDef def : Models.ALL) store.withTable(def.name(), def.keyField(), def.sortField());
        crud = new CrudService(store, ModelDef::name, Clock.fixed(Instant.parse("2026-11-14T10:00:00Z"), ZoneOffset.UTC));
        assets = new FakeAssets(store, "entry-1");
        cleanup = new FeaturedCleanup(store, TABLE, assets);
    }

    private Map<String, Object> validEntry() {
        return map("altText", "A photo", "sortOrder", 0, "cosplayer", map("name", "Sakura"));
    }

    @Test
    void anyoneReadsButOnlyStaffWrite() {
        Map<String, Object> created = crud.create(Models.FEATURED_COSPLAY, MOD, validEntry());
        String id = (String) created.get("id");
        assertEquals(false, created.get("active"), "active defaults to false like the Amplify default");

        assertEquals(1, crud.list(Models.FEATURED_COSPLAY, ANON, null, null, null, null).items().size());
        assertEquals("A photo", crud.get(Models.FEATURED_COSPLAY, ANON, id).get("altText"));

        assertStatus(401, () -> crud.create(Models.FEATURED_COSPLAY, ANON, validEntry()));
        assertStatus(403, () -> crud.create(Models.FEATURED_COSPLAY, ALICE, validEntry()));
        assertStatus(403, () -> crud.update(Models.FEATURED_COSPLAY, ALICE, id, map("active", true)));
        assertEquals(true, crud.update(Models.FEATURED_COSPLAY, MOD, id, map("active", true)).get("active"));
        assertEquals(true, crud.create(Models.FEATURED_COSPLAY, ADMIN, validEntry()).get("createdAt") != null);
    }

    @Test
    void requiredFieldsAreEnforced() {
        for (String field : List.of("altText", "sortOrder", "cosplayer")) {
            Map<String, Object> entry = validEntry();
            entry.remove(field);
            assertStatus(400, () -> crud.create(Models.FEATURED_COSPLAY, MOD, entry));
        }
        String id = (String) crud.create(Models.FEATURED_COSPLAY, MOD, validEntry()).get("id");
        assertStatus(400, () -> crud.update(Models.FEATURED_COSPLAY, MOD, id, map("altText", null)));
    }

    @Test
    void nestedCreditsAndPendingUploadsAreShapeChecked() {
        Map<String, Object> badCredit = validEntry();
        badCredit.put("cosplayer", map("name", 5));
        assertStatus(400, () -> crud.create(Models.FEATURED_COSPLAY, MOD, badCredit));
        Map<String, Object> unknownCreditField = validEntry();
        unknownCreditField.put("photographer", map("handle", "x"));
        assertStatus(400, () -> crud.create(Models.FEATURED_COSPLAY, MOD, unknownCreditField));
        Map<String, Object> notAnObject = validEntry();
        notAnObject.put("cosplayer", "Sakura");
        assertStatus(400, () -> crud.create(Models.FEATURED_COSPLAY, MOD, notAnObject));

        String id = (String) crud.create(Models.FEATURED_COSPLAY, MOD, validEntry()).get("id");
        Map<String, Object> pending = map("version", "v1", "key", "featured/originals/" + id + "/v1.jpg",
                "state", "processing", "startedAt", "2026-11-14T10:00:00.000Z");
        assertEquals("processing",
                ((Map<?, ?>) crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", pending))
                        .get("pendingUpload")).get("state"));

        Map<String, Object> failed = new java.util.HashMap<>(pending);
        failed.put("state", "failed");
        failed.put("reason", "tooSmall");
        crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", failed));

        Map<String, Object> badState = new java.util.HashMap<>(pending);
        badState.put("state", "done");
        assertStatus(400, () -> crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", badState)));
        Map<String, Object> badReason = new java.util.HashMap<>(failed);
        badReason.put("reason", "nope");
        assertStatus(400, () -> crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", badReason)));
        Map<String, Object> missingVersion = new java.util.HashMap<>(pending);
        missingVersion.remove("version");
        assertStatus(400, () -> crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", missingVersion)));

        // Clearing the pending upload (null) is allowed.
        assertNull(crud.update(Models.FEATURED_COSPLAY, MOD, id, map("pendingUpload", null)).get("pendingUpload"));
    }

    @Test
    void rawDeleteIsDisabledForEveryone() {
        String id = (String) crud.create(Models.FEATURED_COSPLAY, MOD, validEntry()).get("id");
        assertStatus(405, () -> crud.delete(Models.FEATURED_COSPLAY, ADMIN, id));
        assertStatus(405, () -> crud.delete(Models.FEATURED_COSPLAY, MOD, id));
        assertStatus(401, () -> crud.delete(Models.FEATURED_COSPLAY, ANON, id));
        assertTrue(store.get(TABLE, "id", id).isPresent());
    }

    @Test
    void cleanupPurgesObjectsThenInvalidatesThenDeletesTheRow() {
        store.put(TABLE, map("id", "entry-1", "altText", "x"));
        for (String key : List.of("featured/originals/entry-1/v1.jpg", "featured/originals/entry-1/v2.png",
                "featured/resized/480/entry-1/v2.webp", "featured/resized/960/entry-1/v2.webp",
                "featured/resized/1600/entry-1/v2.webp",
                // Other entries must stay, including one whose id merely starts with the same text.
                "featured/originals/entry-10/v1.jpg", "featured/resized/480/entry-2/v1.webp", "public/a.png")) {
            assets.objects.put(key, true);
        }

        assertTrue(cleanup.remove(MOD, "entry-1"));

        assertEquals(List.of("featured/originals/entry-10/v1.jpg", "featured/resized/480/entry-2/v1.webp",
                "public/a.png"), List.copyOf(assets.objects.keySet()));
        assertEquals(List.of("delete:2", "delete:1", "delete:1", "delete:1",
                "invalidate:/featured/resized/480/entry-1/*,/featured/resized/960/entry-1/*,/featured/resized/1600/entry-1/*"),
                assets.calls);
        assertTrue(assets.rowStillThereAtInvalidation, "the row is deleted last, after the CDN invalidation");
        assertFalse(store.get(TABLE, "id", "entry-1").isPresent());
    }

    @Test
    void cleanupIsIdempotentAndPurgesLeftoversOfMissingRows() {
        assets.objects.put("featured/originals/gone/v1.jpg", true);
        assertTrue(cleanup.remove(ADMIN, "gone"));
        assertTrue(assets.objects.isEmpty());
        assertTrue(cleanup.remove(ADMIN, "gone"));
    }

    @Test
    void aFailedPurgeKeepsTheRowSoTheAdminCanRetry() {
        store.put(TABLE, map("id", "entry-1"));
        assets.objects.put("featured/originals/entry-1/v1.jpg", true);
        FeaturedAssets failing = new FeaturedAssets() {
            @Override
            public List<String> listKeys(String prefix) {
                return assets.listKeys(prefix);
            }

            @Override
            public void deleteKeys(List<String> keys) {
                throw new IllegalStateException("s3 down");
            }

            @Override
            public void invalidate(List<String> paths) {
                assets.invalidate(paths);
            }
        };
        assertThrows(IllegalStateException.class, () -> new FeaturedCleanup(store, TABLE, failing).remove(MOD, "entry-1"));
        assertTrue(store.get(TABLE, "id", "entry-1").isPresent(), "row kept");
        assertFalse(assets.calls.stream().anyMatch(call -> call.startsWith("invalidate")), "no invalidation before the purge");

        assertTrue(cleanup.remove(MOD, "entry-1"), "a retry completes");
        assertFalse(store.get(TABLE, "id", "entry-1").isPresent());
    }

    @Test
    void cleanupRejectsOutsidersAndUnsafeIds() {
        store.put(TABLE, map("id", "entry-1"));
        assertStatus(401, () -> cleanup.remove(ANON, "entry-1"));
        assertStatus(403, () -> cleanup.remove(ALICE, "entry-1"));
        for (String bad : new String[] {null, "", "../public", "a/b", "a*", "x".repeat(129)}) {
            assertStatus(400, () -> cleanup.remove(MOD, bad));
        }
        assertTrue(store.get(TABLE, "id", "entry-1").isPresent());
        assertTrue(assets.calls.isEmpty());
    }

    @Test
    void keyLayoutMatchesWhatTheResizeLambdaAndFrontendUse() {
        assertEquals("featured/originals/id/", FeaturedKeys.originalsPrefix("id"));
        assertEquals("featured/resized/960/id/", FeaturedKeys.resizedPrefix(960, "id"));
        assertEquals(List.of(480, 960, 1600), FeaturedKeys.VARIANT_WIDTHS);
        assertEquals(4, FeaturedKeys.entryPrefixes("id").size());
    }
}
