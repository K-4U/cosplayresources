package nl.cosplayresources.backend;

import static nl.cosplayresources.backend.AuthorizationTest.ADMIN;
import static nl.cosplayresources.backend.AuthorizationTest.ALICE;
import static nl.cosplayresources.backend.AuthorizationTest.ANON;
import static nl.cosplayresources.backend.AuthorizationTest.BOB;
import static nl.cosplayresources.backend.AuthorizationTest.MOD;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.crud.CrudService;
import nl.cosplayresources.backend.crud.FilterEvaluator;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.InMemoryItemStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

class CrudServiceTest {
    InMemoryItemStore store;
    CrudService crud;

    @BeforeEach
    void setUp() {
        store = new InMemoryItemStore();
        for (ModelDef def : Models.ALL) store.withTable(def.name(), def.keyField());
        crud = new CrudService(store, ModelDef::name,
                Clock.fixed(Instant.parse("2026-11-14T10:00:00.123Z"), ZoneOffset.UTC));
    }

    static void assertStatus(int status, Executable call) {
        assertEquals(status, assertThrows(ApiException.class, call).status());
    }

    static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    @Test
    void createSetsOwnerIdAndTimestampsAndReturnsEveryField() {
        Map<String, Object> created = crud.create(Models.STORE, ALICE, map("name", "Shop", "tagIds", List.of("a")));
        assertNotNull(created.get("id"));
        assertEquals("sub-alice", created.get("owner"));
        assertEquals("2026-11-14T10:00:00.123Z", created.get("createdAt"));
        assertEquals(created.get("createdAt"), created.get("updatedAt"));
        assertTrue(created.containsKey("deletedAt"));
        assertNull(created.get("deletedAt"));
        assertEquals(created, crud.get(Models.STORE, ANON, (String) created.get("id")));
    }

    @Test
    void anonymousCannotWrite() {
        assertStatus(401, () -> crud.create(Models.STORE, ANON, map("name", "x")));
        String id = (String) crud.create(Models.STORE, ALICE, map("name", "x")).get("id");
        assertStatus(401, () -> crud.update(Models.STORE, ANON, id, map("name", "y")));
        assertStatus(401, () -> crud.delete(Models.STORE, ANON, id));
    }

    @Test
    void onlyOwnerModeratorOrAdminCanModifyAStore() {
        String id = (String) crud.create(Models.STORE, ALICE, map("name", "x")).get("id");
        assertStatus(403, () -> crud.update(Models.STORE, BOB, id, map("name", "hacked")));
        assertStatus(403, () -> crud.delete(Models.STORE, BOB, id));
        assertEquals("by-mod", crud.update(Models.STORE, MOD, id, map("name", "by-mod")).get("name"));
        assertEquals("by-admin", crud.update(Models.STORE, ADMIN, id, map("name", "by-admin")).get("name"));
        assertEquals("mine", crud.update(Models.STORE, ALICE, id, map("name", "mine")).get("name"));
        assertEquals(id, crud.delete(Models.STORE, ALICE, id).get("id"));
        assertStatus(404, () -> crud.get(Models.STORE, ANON, id));
    }

    @Test
    void ownerCannotBeForgedOrReassignedByNonPrivilegedUsers() {
        assertStatus(403, () -> crud.create(Models.STORE, ALICE, map("name", "x", "owner", "sub-bob")));
        String id = (String) crud.create(Models.STORE, ALICE, map("name", "x")).get("id");
        assertStatus(403, () -> crud.update(Models.STORE, ALICE, id, map("owner", "sub-bob")));
        assertEquals("sub-bob", crud.update(Models.STORE, ADMIN, id, map("owner", "sub-bob")).get("owner"));
        assertEquals("sub-bob", crud.create(Models.STORE, MOD, map("owner", "sub-bob")).get("owner"));
        assertStatus(400, () -> crud.update(Models.STORE, ADMIN, id, map("id", "other")));
    }

    @Test
    void softDeleteFieldsCanBeSetAndClearedWithNull() {
        String id = (String) crud.create(Models.TIP, ALICE, map("title", "t", "published", true)).get("id");
        assertEquals("2026-01-01", crud.update(Models.TIP, MOD, id, map("deletedAt", "2026-01-01")).get("deletedAt"));
        Map<String, Object> restored = crud.update(Models.TIP, MOD, id, map("deletedAt", null));
        assertNull(restored.get("deletedAt"));
        assertEquals(true, restored.get("published"));
        assertEquals("t", restored.get("title"));

        String comment = (String) crud.create(Models.COMMENT, ALICE, map("content", "c", "tipId", id)).get("id");
        crud.update(Models.COMMENT, ALICE, comment, map("deleted", true));
        assertEquals(0, crud.list(Models.COMMENT, ANON, map("deleted", map("ne", true)), null, null, null)
                .items().size());
    }

    @Test
    void profileAndSettingsAreKeyedByTheCallersSub() {
        assertStatus(400, () -> crud.create(Models.PROFILE, ALICE, map("username", "alice")));
        assertStatus(403, () -> crud.create(Models.PROFILE, ALICE, map("userId", "sub-bob", "username", "x")));
        Map<String, Object> profile = crud.create(Models.PROFILE, ALICE, map("userId", "sub-alice", "username",
                "alice", "socialLinks", map("site", "https://example.org")));
        assertEquals("sub-alice", profile.get("owner"));
        assertStatus(409, () -> crud.create(Models.PROFILE, ALICE, map("userId", "sub-alice")));
        assertEquals(1, crud.list(Models.PROFILE, ANON, map("username", map("eq", "alice")), null, null, null)
                .items().size());
        assertStatus(403, () -> crud.update(Models.PROFILE, MOD, "sub-alice", map("bio", "x")));

        crud.create(Models.USER_SETTINGS, ALICE, map("userId", "sub-alice", "themeMode", "dark"));
        assertStatus(401, () -> crud.get(Models.USER_SETTINGS, ANON, "sub-alice"));
        assertStatus(403, () -> crud.get(Models.USER_SETTINGS, BOB, "sub-alice"));
        assertEquals("dark", crud.get(Models.USER_SETTINGS, ALICE, "sub-alice").get("themeMode"));
        assertEquals("dark", crud.get(Models.USER_SETTINGS, ADMIN, "sub-alice").get("themeMode"));
    }

    @Test
    void favouritesListOnlyReturnsOwnRows() {
        crud.create(Models.TIP_FAVOURITE, ALICE, map("tipId", "t1"));
        crud.create(Models.TIP_FAVOURITE, BOB, map("tipId", "t1"));
        String bobs = (String) crud.create(Models.TIP_FAVOURITE, BOB, map("tipId", "t2")).get("id");

        assertStatus(401, () -> crud.list(Models.TIP_FAVOURITE, ANON, null, null, null, null));
        assertEquals(1, crud.list(Models.TIP_FAVOURITE, ALICE, null, null, null, null).items().size());
        assertEquals(2, crud.list(Models.TIP_FAVOURITE, BOB, null, null, null, null).items().size());
        assertEquals(0, crud.list(Models.TIP_FAVOURITE, MOD, null, null, null, null).items().size());
        assertEquals(3, crud.list(Models.TIP_FAVOURITE, ADMIN, null, null, null, null).items().size());
        assertStatus(403, () -> crud.get(Models.TIP_FAVOURITE, ALICE, bobs));
        assertStatus(403, () -> crud.delete(Models.TIP_FAVOURITE, ALICE, bobs));
        assertStatus(400, () -> crud.create(Models.TIP_FAVOURITE, ALICE, map()));
    }

    @Test
    void tagsAndNewsRequireTheRightGroup() {
        assertStatus(401, () -> crud.create(Models.STORE_TAG, ANON, map("name", "n", "slug", "s")));
        crud.create(Models.STORE_TAG, ALICE, map("id", "storetag-alice", "name", "n", "slug", "s"));
        assertStatus(403, () -> crud.update(Models.STORE_TAG, ALICE, "storetag-alice", map("name", "other")));
        assertStatus(403, () -> crud.delete(Models.STORE_TAG, ALICE, "storetag-alice"));
        assertStatus(400, () -> crud.create(Models.STORE_TAG, ADMIN, map("name", "n")));
        Map<String, Object> tag = crud.create(Models.STORE_TAG, ADMIN, map("id", "storetag-x", "name", "n", "slug", "s"));
        assertEquals("storetag-x", tag.get("id"));
        assertStatus(400, () -> crud.update(Models.STORE_TAG, ADMIN, "storetag-x", map("name", null)));

        assertStatus(403, () -> crud.create(Models.NEWS_ITEM, ALICE, map("title", "t")));
        Map<String, Object> news = crud.create(Models.NEWS_ITEM, MOD, map("title", "t", "owner", "sub-mod"));
        assertEquals("sub-mod", news.get("owner"));
        assertStatus(403, () -> crud.create(Models.AUDIT_LOG, MOD,
                map("actorId", "a", "entityType", "Store", "entityId", "1", "action", "update")));
    }

    @Test
    void inputIsValidated() {
        assertStatus(400, () -> crud.create(Models.STORE, ALICE, map("nope", 1)));
        assertStatus(400, () -> crud.create(Models.STORE, ALICE, map("name", 5)));
        assertStatus(400, () -> crud.create(Models.TIP, ALICE, map("skillLevel", "high")));
        assertStatus(400, () -> crud.create(Models.TIP, ALICE, map("tagIds", "not-a-list")));
        assertStatus(400, () -> crud.create(Models.STORE, ALICE, null));
        // Server-managed fields echoed back by the client are ignored, not rejected.
        assertNotNull(crud.create(Models.STORE, ALICE, map("name", "x", "createdAt", "1999", "__typename", "Store")));
    }

    @Test
    void listPaginatesOverMatchingRows() {
        for (int i = 0; i < 25; i++) {
            crud.create(Models.TIP, ALICE, map("id", String.format("tip-%02d", i), "published", i % 2 == 0));
        }
        Map<String, Object> published = map("published", map("eq", true));
        List<Object> seen = new ArrayList<>();
        String token = null;
        int pages = 0;
        do {
            CrudService.ListResult page = crud.list(Models.TIP, ANON, published, 5, token, null);
            assertTrue(page.items().size() <= 5);
            page.items().forEach(i -> seen.add(i.get("id")));
            token = page.nextToken();
            pages++;
        } while (token != null);
        assertEquals(13, seen.size());
        assertEquals(13, seen.stream().distinct().count());
        assertTrue(pages >= 3);
        assertEquals(25, crud.list(Models.TIP, ANON, null, null, null, null).items().size());
        assertStatus(400, () -> crud.list(Models.TIP, ANON, null, 5, "garbage", null));
    }

    @Test
    void sortDirectionOrdersByCreatedAt() {
        store.put("NewsItem", map("id", "a", "title", "old", "createdAt", "2026-01-01T00:00:00.000Z"));
        store.put("NewsItem", map("id", "b", "title", "new", "createdAt", "2026-03-01T00:00:00.000Z"));
        store.put("NewsItem", map("id", "c", "title", "mid", "createdAt", "2026-02-01T00:00:00.000Z"));
        CrudService.ListResult first = crud.list(Models.NEWS_ITEM, ANON, null, 2, null, "DESC");
        assertEquals(List.of("b", "c"), first.items().stream().map(i -> i.get("id")).toList());
        CrudService.ListResult second = crud.list(Models.NEWS_ITEM, ANON, null, 2, first.nextToken(), "DESC");
        assertEquals(List.of("a"), second.items().stream().map(i -> i.get("id")).toList());
        assertNull(second.nextToken());
        assertStatus(400, () -> crud.list(Models.NEWS_ITEM, ANON, null, 2, null, "sideways"));
    }

    @Test
    void auditLogListUsesIndexFieldsAndGroups() {
        for (int i = 0; i < 5; i++) {
            store.put("AuditLog", map("id", "log-" + i, "actorId", "a", "entityType", i < 3 ? "Store" : "Tip",
                    "entityId", "e" + i, "action", "update"));
        }
        assertStatus(403, () -> crud.list(Models.AUDIT_LOG, ALICE, null, null, null, null));
        assertEquals(5, crud.list(Models.AUDIT_LOG, MOD, null, null, null, null).items().size());
        Map<String, Object> byType = map("entityType", map("eq", "Store"));
        CrudService.ListResult page = crud.list(Models.AUDIT_LOG, ADMIN, byType, 2, null, null);
        assertEquals(2, page.items().size());
        assertEquals(1, crud.list(Models.AUDIT_LOG, ADMIN, byType, 2, page.nextToken(), null).items().size());
    }

    @Test
    void filterOperators() {
        Map<String, Object> item = map("name", "Fabric Store", "tagIds", List.of("a", "b"), "votes", 3,
                "published", true);
        assertTrue(FilterEvaluator.matches(item, null));
        assertTrue(FilterEvaluator.matches(item, map("name", map("contains", "Fabric"))));
        assertTrue(FilterEvaluator.matches(item, map("tagIds", map("contains", "b"))));
        assertFalse(FilterEvaluator.matches(item, map("tagIds", map("contains", "c"))));
        assertTrue(FilterEvaluator.matches(item, map("or",
                List.of(map("tagIds", map("contains", "c")), map("tagIds", map("contains", "a"))))));
        assertFalse(FilterEvaluator.matches(item, map("and",
                List.of(map("tagIds", map("contains", "c")), map("tagIds", map("contains", "a"))))));
        assertTrue(FilterEvaluator.matches(item, map("not", map("published", map("eq", false)))));
        assertTrue(FilterEvaluator.matches(item, map("deleted", map("ne", true))));
        assertFalse(FilterEvaluator.matches(item, map("deleted", map("eq", false))));
        assertTrue(FilterEvaluator.matches(item, map("votes", map("ge", 3, "lt", 4))));
        assertTrue(FilterEvaluator.matches(item, map("name", map("beginsWith", "Fab"))));
        assertTrue(FilterEvaluator.matches(item, map("deletedAt", map("attributeExists", false))));
        assertTrue(FilterEvaluator.matches(item, map("published", map("eq", true), "votes", map("eq", 3.0))));
        assertStatus(400, () -> FilterEvaluator.matches(item, map("name", map("regex", "x"))));
    }

    @Test
    void legacyOwnerFormatStillGrantsOwnership() {
        store.put("Store", map("id", "s1", "name", "old", "owner", "sub-alice::alice"));
        assertEquals("new", crud.update(Models.STORE, ALICE, "s1", map("name", "new")).get("name"));
        Caller other = Caller.of("sub-al", "al");
        assertStatus(403, () -> crud.update(Models.STORE, other, "s1", map("name", "x")));
    }
}
