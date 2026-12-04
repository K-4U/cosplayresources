package nl.cosplayresources.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import nl.cosplayresources.backend.model.FieldType;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import org.junit.jupiter.api.Test;

/**
 * The model records are the single definition of each model. These tests pin what was ported from the Amplify
 * schema, so a record edit that changes a field, type or required flag is a visible test change.
 */
class ModelRecordsTest {

    @Test
    void outputRecordIsInputPlusTimestamps() {
        for (ModelDef def : Models.ALL) {
            List<String> expected = new ArrayList<>(names(def.inputType().getRecordComponents()));
            if (!expected.contains(def.keyField())) expected.add(0, def.keyField());
            expected.add("createdAt");
            expected.add("updatedAt");
            assertEquals(expected, names(def.outputType().getRecordComponents()), def.name());
            assertEquals(def.name() + "Input", def.inputType().getSimpleName(), def.name());
        }
    }

    @Test
    void requiredFieldsMatchTheAmplifySchema() {
        Map<String, Set<String>> required = new TreeMap<>();
        for (ModelDef def : Models.ALL) {
            if (!def.required().isEmpty()) required.put(def.name(), def.required());
        }
        assertEquals(new TreeMap<>(Map.ofEntries(
                Map.entry("AuditLog", Set.of("actorId", "entityType", "entityId", "action")),
                Map.entry("FeaturedCosplay", Set.of("altText", "active", "sortOrder", "cosplayer")),
                Map.entry("MaterialMapping", Set.of("materialName")),
                Map.entry("NewsItem", Set.of("title")),
                Map.entry("Profile", Set.of("userId")),
                Map.entry("StoreFavourite", Set.of("storeId")),
                Map.entry("StoreTag", Set.of("name", "slug")),
                Map.entry("StoreTagCategory", Set.of("name", "slug")),
                Map.entry("TipFavourite", Set.of("tipId")),
                Map.entry("TipTag", Set.of("name", "slug")),
                Map.entry("TipTagCategory", Set.of("name", "slug")),
                Map.entry("ModuleSettings", Set.of("userId", "moduleKey")),
                Map.entry("Draft", Set.of("entityType", "entityId")))), new TreeMap<>(required));
    }

    @Test
    void fieldTypesComeFromTheRecords() {
        assertEquals(FieldType.JSON, Models.PROFILE.fields().get("socialLinks"));
        assertEquals(FieldType.INT, Models.TIP.fields().get("skillLevel"));
        assertEquals(FieldType.STRING_LIST, Models.TIP.fields().get("requiredMaterials"));
        assertEquals(FieldType.BOOL, Models.COMMENT.fields().get("deleted"));
        assertEquals(FieldType.STRING, Models.STORE.fields().get("deletedAt"));
        assertTrue(Models.ALL.stream().allMatch(def -> def.fields().get(def.keyField()) == FieldType.STRING));
        // Amplify: Store had 15 fields (13 plus screenshotFailedAt and published) and Tip 13 (12 plus readingMinutes), each plus the generated id.
        assertEquals(16, Models.STORE.fields().size());
        assertEquals(14, Models.TIP.fields().size());
    }

    private static List<String> names(RecordComponent[] components) {
        return Arrays.stream(components).map(RecordComponent::getName).toList();
    }
}
