package nl.cosplayresources.backend.model;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import nl.cosplayresources.backend.model.dto.AuditLog;
import nl.cosplayresources.backend.model.dto.AuditLogInput;
import nl.cosplayresources.backend.model.dto.Comment;
import nl.cosplayresources.backend.model.dto.CommentInput;
import nl.cosplayresources.backend.model.dto.Draft;
import nl.cosplayresources.backend.model.dto.DraftInput;
import nl.cosplayresources.backend.model.dto.FeaturedCosplay;
import nl.cosplayresources.backend.model.dto.FeaturedCosplayInput;
import nl.cosplayresources.backend.model.dto.MaterialMapping;
import nl.cosplayresources.backend.model.dto.MaterialMappingInput;
import nl.cosplayresources.backend.model.dto.ModuleSettings;
import nl.cosplayresources.backend.model.dto.ModuleSettingsInput;
import nl.cosplayresources.backend.model.dto.NewsItem;
import nl.cosplayresources.backend.model.dto.NewsItemInput;
import nl.cosplayresources.backend.model.dto.Profile;
import nl.cosplayresources.backend.model.dto.ProfileInput;
import nl.cosplayresources.backend.model.dto.Store;
import nl.cosplayresources.backend.model.dto.StoreFavourite;
import nl.cosplayresources.backend.model.dto.StoreFavouriteInput;
import nl.cosplayresources.backend.model.dto.StoreInput;
import nl.cosplayresources.backend.model.dto.StoreTag;
import nl.cosplayresources.backend.model.dto.StoreTagCategory;
import nl.cosplayresources.backend.model.dto.StoreTagCategoryInput;
import nl.cosplayresources.backend.model.dto.StoreTagInput;
import nl.cosplayresources.backend.model.dto.Tip;
import nl.cosplayresources.backend.model.dto.TipFavourite;
import nl.cosplayresources.backend.model.dto.TipFavouriteInput;
import nl.cosplayresources.backend.model.dto.TipInput;
import nl.cosplayresources.backend.model.dto.TipTag;
import nl.cosplayresources.backend.model.dto.TipTagCategory;
import nl.cosplayresources.backend.model.dto.TipTagCategoryInput;
import nl.cosplayresources.backend.model.dto.TipTagInput;
import nl.cosplayresources.backend.model.dto.Vote;
import nl.cosplayresources.backend.model.dto.VoteInput;

/**
 * Registry of every persisted model: its records (package {@code model.dto}), REST path, key and authorization
 * rules. Ported from {@code amplify/data/resource.ts}; see {@code docs/migration/parity-checklist.md} section 1.
 */
public final class Models {
    private Models() {
    }

    public static final ModelDef PROFILE = ModelDef.of("profiles", "userId", Profile.class, ProfileInput.class)
            .publicRead().ownerRule();

    // Per-user preferences, one row per (user, module): composite key userId + moduleKey. Amplify: owner only, on
    // purpose no Admin rule (an Admin-group list would return everybody's rows), no public read.
    public static final ModelDef MODULE_SETTINGS = ModelDef.of("module-settings", "userId", ModuleSettings.class, ModuleSettingsInput.class)
            .sortKey("moduleKey").ownerRule().withoutAdmin();

    // Generic working copy of any draftable entity: composite key entityType + entityId (the id of the live row
    // that publishing creates). Amplify: owner (the author of the entity), Moderator all, Admin all, NO public read:
    // unpublished content must stay unreachable without a token.
    public static final ModelDef DRAFT = ModelDef.of("drafts", "entityType", Draft.class, DraftInput.class)
            .sortKey("entityId").ownerRule().moderatorWrite();

    public static final ModelDef STORE_TAG = ModelDef.of("store-tags", "id", StoreTag.class, StoreTagInput.class)
            .publicRead().authenticatedCreate();

    public static final ModelDef STORE_TAG_CATEGORY = ModelDef.of("store-tag-categories", "id", StoreTagCategory.class, StoreTagCategoryInput.class)
            .publicRead();

    public static final ModelDef TIP_TAG_CATEGORY = ModelDef.of("tip-tag-categories", "id", TipTagCategory.class, TipTagCategoryInput.class)
            .publicRead();

    public static final ModelDef TIP_TAG = ModelDef.of("tip-tags", "id", TipTag.class, TipTagInput.class)
            .publicRead().authenticatedCreate();

    public static final ModelDef STORE = ModelDef.of("stores", "id", Store.class, StoreInput.class)
            .publicRead().ownerRule().moderatorWrite();

    public static final ModelDef TIP = ModelDef.of("tips", "id", Tip.class, TipInput.class)
            .publicRead().ownerRule().moderatorWrite();

    public static final ModelDef NEWS_ITEM = ModelDef.of("news-items", "id", NewsItem.class, NewsItemInput.class)
            .publicRead().moderatorWrite();

    // Amplify: raw delete disabled and `deleted` / `owner` read-only for every client: the only way to remove a comment
    // is the soft-delete operation (POST /api/ops/soft-delete-comment), which anonymises it and audits it in one
    // transaction. The owner of a new comment is always the caller.
    public static final ModelDef COMMENT = ModelDef.of("comments", "id", Comment.class, CommentInput.class)
            .publicRead().ownerRule().moderatorWrite().withoutDelete().readOnlyFields("deleted", "owner");

    public static final ModelDef VOTE = ModelDef.of("votes", "id", Vote.class, VoteInput.class)
            .publicRead().ownerRule();

    public static final ModelDef TIP_FAVOURITE = ModelDef.of("tip-favourites", "id", TipFavourite.class, TipFavouriteInput.class)
            .ownerRule();

    public static final ModelDef STORE_FAVOURITE = ModelDef.of("store-favourites", "id", StoreFavourite.class, StoreFavouriteInput.class)
            .ownerRule();

    public static final ModelDef MATERIAL_MAPPING = ModelDef.of("material-mappings", "id", MaterialMapping.class, MaterialMappingInput.class)
            .publicRead();

    public static final ModelDef AUDIT_LOG = ModelDef.of("audit-logs", "id", AuditLog.class, AuditLogInput.class)
            .index("entityType").index("actorId").index("entityId").index("targetUserId")
            .moderatorRead();

    // Amplify: publicApiKey read, Moderator read/create/update/delete, Admin all, raw delete disabled. Removal goes
    // through FeaturedCleanup (POST /api/ops/remove-featured-cosplay), which also purges S3 and the CDN.
    public static final ModelDef FEATURED_COSPLAY = ModelDef.of("featured-cosplays", "id", FeaturedCosplay.class, FeaturedCosplayInput.class)
            .publicRead().moderatorWrite().withoutDelete()
            .defaultValue("active", false).validator(FeaturedCosplayRules::validate);

    public static final List<ModelDef> ALL = List.of(PROFILE, MODULE_SETTINGS, STORE_TAG, STORE_TAG_CATEGORY,
            TIP_TAG_CATEGORY, TIP_TAG, STORE, TIP, NEWS_ITEM, DRAFT, COMMENT, VOTE, TIP_FAVOURITE, STORE_FAVOURITE,
            MATERIAL_MAPPING, AUDIT_LOG, FEATURED_COSPLAY);

    private static final Map<String, ModelDef> BY_PATH = new LinkedHashMap<>();

    static {
        for (ModelDef def : ALL) BY_PATH.put(def.path(), def);
    }

    public static Optional<ModelDef> byPath(String path) {
        return Optional.ofNullable(BY_PATH.get(path));
    }
}
