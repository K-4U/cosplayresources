package nl.cosplayresources.backend.model;

import static nl.cosplayresources.backend.model.FieldType.BOOL;
import static nl.cosplayresources.backend.model.FieldType.INT;
import static nl.cosplayresources.backend.model.FieldType.JSON;
import static nl.cosplayresources.backend.model.FieldType.STRING;
import static nl.cosplayresources.backend.model.FieldType.STRING_LIST;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Registry of every persisted model. Field lists and rules are ported from {@code amplify/data/resource.ts};
 * see {@code docs/migration/parity-checklist.md} section 1.
 */
public final class Models {
    private Models() {
    }

    public static final ModelDef PROFILE = ModelDef.of("Profile", "profiles", "userId")
            .strings("username", "nickname", "pronouns", "bio")
            .field("socialLinks", JSON)
            .strings("profilePic", "owner")
            .publicRead().ownerRule();

    // Deliberate difference D1: Amplify also had publicApiKey read here. Add .publicRead() to restore that
    // (and remove /api/user-settings from api-routes.json so API Gateway stops requiring a token).
    public static final ModelDef USER_SETTINGS = ModelDef.of("UserSettings", "user-settings", "userId")
            .strings("themeMode", "defaultPage", "tipsViewMode", "storesViewMode", "tipsSortBy", "storesSortBy",
                    "language")
            .field("tipWizardDisabled", BOOL)
            .strings("navLayout")
            .field("hasSeenPreferencesHint", BOOL)
            .strings("owner")
            .ownerRule();

    public static final ModelDef STORE_TAG = tag("StoreTag", "store-tags");
    public static final ModelDef STORE_TAG_CATEGORY = tagCategory("StoreTagCategory", "store-tag-categories");
    public static final ModelDef TIP_TAG_CATEGORY = tagCategory("TipTagCategory", "tip-tag-categories");
    public static final ModelDef TIP_TAG = tag("TipTag", "tip-tags");

    public static final ModelDef STORE = ModelDef.of("Store", "stores")
            .strings("name", "url", "description")
            .field("tagIds", STRING_LIST)
            .strings("screenshotKey", "faviconUrl", "priceRange", "shippingTime")
            .field("shipFrom", STRING_LIST)
            .strings("deletedAt", "owner")
            .publicRead().ownerRule().moderatorWrite();

    public static final ModelDef TIP = ModelDef.of("Tip", "tips")
            .strings("title", "content")
            .field("imageKeys", STRING_LIST)
            .field("tagIds", STRING_LIST)
            .field("skillLevel", INT)
            .strings("timeRequired", "budgetImpact")
            .field("requiredMaterials", STRING_LIST)
            .field("safetyWarnings", STRING_LIST)
            .field("published", BOOL)
            .strings("deletedAt", "owner")
            .publicRead().ownerRule().moderatorWrite();

    public static final ModelDef NEWS_ITEM = ModelDef.of("NewsItem", "news-items")
            .required("title", STRING)
            .strings("content", "summary")
            .field("published", BOOL)
            .strings("owner")
            .publicRead().moderatorWrite();

    public static final ModelDef COMMENT = ModelDef.of("Comment", "comments")
            .strings("content", "storeId", "tipId", "newsItemId", "commentType", "parentCommentId")
            .field("deleted", BOOL)
            .strings("owner")
            .publicRead().ownerRule().moderatorWrite();

    public static final ModelDef VOTE = ModelDef.of("Vote", "votes")
            .field("value", INT)
            .strings("storeId", "tipId", "owner")
            .publicRead().ownerRule();

    public static final ModelDef TIP_FAVOURITE = ModelDef.of("TipFavourite", "tip-favourites")
            .required("tipId", STRING)
            .strings("owner")
            .ownerRule();

    public static final ModelDef STORE_FAVOURITE = ModelDef.of("StoreFavourite", "store-favourites")
            .required("storeId", STRING)
            .strings("owner")
            .ownerRule();

    public static final ModelDef MATERIAL_MAPPING = ModelDef.of("MaterialMapping", "material-mappings")
            .required("materialName", STRING)
            .strings("tagId")
            .publicRead();

    public static final ModelDef AUDIT_LOG = ModelDef.of("AuditLog", "audit-logs")
            .required("actorId", STRING)
            .strings("actorName")
            .required("entityType", STRING)
            .required("entityId", STRING)
            .strings("entityLabel")
            .required("action", STRING)
            .strings("field", "oldValue", "newValue")
            .index("entityType").index("actorId").index("entityId")
            .moderatorRead();

    public static final List<ModelDef> ALL = List.of(PROFILE, USER_SETTINGS, STORE_TAG, STORE_TAG_CATEGORY,
            TIP_TAG_CATEGORY, TIP_TAG, STORE, TIP, NEWS_ITEM, COMMENT, VOTE, TIP_FAVOURITE, STORE_FAVOURITE,
            MATERIAL_MAPPING, AUDIT_LOG);

    /**
     * JAX-RS path-parameter regex listing every model path. It has to be a compile-time constant;
     * {@code ModelsTest} checks it against {@link #ALL}.
     */
    public static final String PATH_REGEX = "profiles|user-settings|store-tags|store-tag-categories"
            + "|tip-tag-categories|tip-tags|stores|tips|news-items|comments|votes|tip-favourites|store-favourites"
            + "|material-mappings|audit-logs";

    private static final Map<String, ModelDef> BY_PATH = new LinkedHashMap<>();

    static {
        for (ModelDef def : ALL) BY_PATH.put(def.path(), def);
    }

    public static Optional<ModelDef> byPath(String path) {
        return Optional.ofNullable(BY_PATH.get(path));
    }

    private static ModelDef tag(String name, String path) {
        return ModelDef.of(name, path)
                .required("name", STRING).required("slug", STRING)
                .strings("color", "categoryId")
                .publicRead();
    }

    private static ModelDef tagCategory(String name, String path) {
        return ModelDef.of(name, path)
                .required("name", STRING).required("slug", STRING)
                .field("sortOrder", INT)
                .publicRead();
    }
}
