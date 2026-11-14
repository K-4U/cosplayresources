package nl.cosplayresources.api;

import jakarta.annotation.Priority;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import jakarta.enterprise.inject.Produces;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.store.InMemoryItemStore;
import nl.cosplayresources.backend.store.ItemStore;

/** Replaces DynamoDB with an in-memory store for API tests. */
@ApplicationScoped
public class TestBeans {
    static final InMemoryItemStore STORE = new InMemoryItemStore();

    static {
        for (ModelDef def : Models.ALL) STORE.withTable(def.name(), def.keyField());
    }

    @Produces
    @Alternative
    @Priority(1)
    @ApplicationScoped
    ItemStore inMemoryStore() {
        return STORE;
    }
}
