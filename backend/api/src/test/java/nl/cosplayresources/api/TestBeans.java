package nl.cosplayresources.api;

import jakarta.annotation.Priority;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import jakarta.enterprise.inject.Produces;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import nl.cosplayresources.backend.featured.FeaturedAssets;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.store.InMemoryItemStore;
import nl.cosplayresources.backend.store.ItemStore;

/** Replaces DynamoDB with an in-memory store for API tests. */
@ApplicationScoped
public class TestBeans {
    static final InMemoryItemStore STORE = new InMemoryItemStore();

    static {
        for (ModelDef def : Models.ALL) STORE.withTable(def.name(), def.keyField(), def.sortField());
    }

    @Produces
    @Alternative
    @Priority(1)
    @ApplicationScoped
    ItemStore inMemoryStore() {
        return STORE;
    }

    /** Records what the featured cleanup does to S3 and CloudFront. */
    static final class RecordingAssets implements FeaturedAssets {
        final TreeSet<String> objects = new TreeSet<>();
        final List<String> invalidations = new ArrayList<>();

        @Override
        public List<String> listKeys(String prefix) {
            return objects.stream().filter(key -> key.startsWith(prefix)).toList();
        }

        @Override
        public void deleteKeys(List<String> keys) {
            objects.removeAll(keys);
        }

        @Override
        public void invalidate(List<String> paths) {
            invalidations.addAll(paths);
        }
    }

    static final RecordingAssets ASSETS = new RecordingAssets();

    @Produces
    @Alternative
    @Priority(1)
    @ApplicationScoped
    FeaturedAssets recordingAssets() {
        return ASSETS;
    }
}
