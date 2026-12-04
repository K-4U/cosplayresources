package nl.cosplayresources.backend.featured;

import java.util.logging.Logger;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.ItemStore;

/**
 * {@code removeFeaturedCosplay(id)}: purges every S3 object of the entry, invalidates the CDN and deletes the row
 * LAST, so a failed run can simply be retried (the row still exists, so the admin UI still shows the entry).
 * Idempotent. Ported from {@code amplify/functions/featured-cleanup}.
 */
public final class FeaturedCleanup {
    private static final Logger LOG = Logger.getLogger(FeaturedCleanup.class.getName());

    private final ItemStore store;
    private final String table;
    private final FeaturedAssets assets;

    public FeaturedCleanup(ItemStore store, String table, FeaturedAssets assets) {
        this.store = store;
        this.table = table;
        this.assets = assets;
    }

    /** Admin and Moderator only (the Amplify mutation allowed exactly those groups). */
    public boolean remove(Caller caller, String id) {
        if (!caller.authenticated()) throw ApiException.unauthorized();
        if (!caller.isAdmin() && !caller.isModerator()) throw ApiException.forbidden("not_moderator", id);
        // The id becomes part of S3 prefixes that are deleted recursively: never accept anything but a plain token.
        if (!FeaturedKeys.isSafeToken(id)) throw ApiException.badRequest("Invalid id");

        String keyField = Models.FEATURED_COSPLAY.keyField();
        if (store.get(table, keyField, id).isEmpty()) {
            LOG.info("Featured entry " + id + " not found, purging any leftover objects");
        }

        int deleted = 0;
        for (String prefix : FeaturedKeys.entryPrefixes(id)) {
            var keys = assets.listKeys(prefix);
            if (!keys.isEmpty()) assets.deleteKeys(keys);
            deleted += keys.size();
        }
        LOG.info("Featured entry " + id + ": deleted " + deleted + " object(s)");

        // Only after the objects are gone: invalidating earlier would let CloudFront re-cache them from S3.
        assets.invalidate(FeaturedKeys.variantPaths(id));
        store.delete(table, keyField, id);
        return true;
    }
}
