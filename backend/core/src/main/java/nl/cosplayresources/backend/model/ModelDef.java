package nl.cosplayresources.backend.model;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Describes one persisted model: its REST path, table, fields and authorization rules.
 * This is the single source of truth for validation, authorization and the generated OpenAPI schema.
 *
 * <p>Authorization rules map one-to-one onto the Amplify rules they replace:
 * <ul>
 *   <li>{@code publicRead} = {@code allow.publicApiKey().to(['read'])}</li>
 *   <li>{@code ownerRule} = {@code allow.owner().identityClaim('sub')}</li>
 *   <li>{@code moderatorWrite} = {@code allow.group('Moderator').to(['read','create','update','delete'])}</li>
 *   <li>{@code moderatorRead} = {@code allow.group('Moderator').to(['read'])}</li>
 *   <li>Admin always has full access ({@code allow.group('Admin')}).</li>
 * </ul>
 */
public final class ModelDef {
    public static final String CREATED_AT = "createdAt";
    public static final String UPDATED_AT = "updatedAt";
    public static final String OWNER = "owner";

    private final String name;
    private final String path;
    private final String keyField;
    private final Map<String, FieldType> fields = new LinkedHashMap<>();
    private final Set<String> required = new LinkedHashSet<>();
    private final Map<String, String> indexes = new LinkedHashMap<>();
    private boolean publicRead;
    private boolean ownerRule;
    private boolean moderatorWrite;
    private boolean moderatorRead;

    private ModelDef(String name, String path, String keyField) {
        this.name = name;
        this.path = path;
        this.keyField = keyField;
        fields.put(keyField, FieldType.STRING);
    }

    public static ModelDef of(String name, String path) {
        return new ModelDef(name, path, "id");
    }

    public static ModelDef of(String name, String path, String keyField) {
        return new ModelDef(name, path, keyField);
    }

    public ModelDef field(String field, FieldType type) {
        fields.put(field, type);
        return this;
    }

    public ModelDef required(String field, FieldType type) {
        fields.put(field, type);
        required.add(field);
        return this;
    }

    public ModelDef strings(String... names) {
        for (String n : names) fields.put(n, FieldType.STRING);
        return this;
    }

    /** Declares a global secondary index on {@code field}; the index name is {@code by<Field>}. */
    public ModelDef index(String field) {
        indexes.put(field, "by" + Character.toUpperCase(field.charAt(0)) + field.substring(1));
        return this;
    }

    public ModelDef publicRead() {
        this.publicRead = true;
        return this;
    }

    public ModelDef ownerRule() {
        this.ownerRule = true;
        return this;
    }

    public ModelDef moderatorWrite() {
        this.moderatorWrite = true;
        return this;
    }

    public ModelDef moderatorRead() {
        this.moderatorRead = true;
        return this;
    }

    public String name() {
        return name;
    }

    public String path() {
        return path;
    }

    public String keyField() {
        return keyField;
    }

    public Map<String, FieldType> fields() {
        return fields;
    }

    public Set<String> required() {
        return required;
    }

    public Map<String, String> indexes() {
        return indexes;
    }

    public boolean isPublicRead() {
        return publicRead;
    }

    public boolean hasOwnerRule() {
        return ownerRule;
    }

    public boolean isModeratorWrite() {
        return moderatorWrite;
    }

    public boolean isModeratorRead() {
        return moderatorRead;
    }

    /** Environment variable that carries this model's DynamoDB table name, e.g. {@code TABLE_STORE_TAG}. */
    public String tableEnvVar() {
        return "TABLE_" + name.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toUpperCase();
    }
}
