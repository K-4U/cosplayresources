package nl.cosplayresources.backend.model;

import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import nl.cosplayresources.backend.model.dto.ModelInput;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Describes one persisted model: its REST path, key, fields and authorization rules.
 * Fields come from the model's input record (package {@code model.dto}). Those records are also what the OpenAPI
 * document, and the frontend's generated TypeScript, are built from, so the records are the single definition.
 *
 * <p>Authorization rules map one-to-one onto the Amplify rules they replace:
 * <ul>
 *   <li>{@code publicRead} = {@code allow.publicApiKey().to(['read'])}</li>
 *   <li>{@code ownerRule} = {@code allow.owner().identityClaim('sub')}</li>
 *   <li>{@code moderatorWrite} = {@code allow.group('Moderator').to(['read','create','update','delete'])}</li>
 *   <li>{@code moderatorRead} = {@code allow.group('Moderator').to(['read'])}</li>
 *   <li>{@code authenticatedCreate} = {@code allow.authenticated().to(['create'])}</li>
 *   <li>Admin has full access ({@code allow.group('Admin')}) unless the model says {@link #withoutAdmin()}.</li>
 * </ul>
 */
public final class ModelDef {
    public static final String CREATED_AT = "createdAt";
    public static final String UPDATED_AT = "updatedAt";
    public static final String OWNER = "owner";

    private final String name;
    private final String path;
    private final String keyField;
    private String sortField;
    private final Map<String, FieldType> fields = new LinkedHashMap<>();
    private final Set<String> required = new LinkedHashSet<>();
    private final Map<String, String> indexes = new LinkedHashMap<>();
    private boolean publicRead;
    private boolean ownerRule;
    private boolean moderatorWrite;
    private boolean moderatorRead;
    private boolean authenticatedCreate;
    private boolean deleteDisabled;
    private boolean adminAccess = true;
    private final Set<String> readOnly = new LinkedHashSet<>();
    private final Map<String, Object> defaults = new LinkedHashMap<>();
    private Consumer<Map<String, Object>> validator = fields -> {
    };

    private final Class<? extends Record> outputType;
    private final Class<? extends ModelInput> inputType;

    private ModelDef(String path, String keyField, Class<? extends Record> outputType,
            Class<? extends ModelInput> inputType) {
        this.name = outputType.getSimpleName();
        this.path = path;
        this.keyField = keyField;
        this.outputType = outputType;
        this.inputType = inputType;
        fields.put(keyField, FieldType.STRING);
        for (RecordComponent component : inputType.getRecordComponents()) {
            fields.put(component.getName(), fieldType(component));
            Schema schema = component.getAccessor().getAnnotation(Schema.class);
            if (schema != null && schema.required()) required.add(component.getName());
        }
    }

    /**
     * Defines a model from its records. Fields, their types and the required ones are read from
     * {@code inputType}; {@code outputType} is what the API returns (the input fields plus createdAt/updatedAt).
     *
     * @param path     REST collection path segment, e.g. {@code stores}
     * @param keyField partition key: {@code id} or {@code userId}
     */
    public static ModelDef of(String path, String keyField, Class<? extends Record> outputType,
            Class<? extends ModelInput> inputType) {
        return new ModelDef(path, keyField, outputType, inputType);
    }

    private static FieldType fieldType(RecordComponent component) {
        Class<?> type = component.getType();
        if (type == String.class) return FieldType.STRING;
        if (type == Integer.class || type == Long.class) return FieldType.INT;
        if (type == Boolean.class) return FieldType.BOOL;
        if (type == Object.class) return FieldType.JSON;
        if (type == List.class && component.getGenericType() instanceof ParameterizedType list
                && list.getActualTypeArguments()[0] == String.class) {
            return FieldType.STRING_LIST;
        }
        throw new IllegalArgumentException("Unsupported field type " + component.getGenericType() + " for "
                + component.getDeclaringRecord().getSimpleName() + "." + component.getName());
    }

    /**
     * Makes the key composite: {@code field} becomes the sort key. The REST path of a single row is then
     * {@code /<path>/<partition key>/<sort key>}.
     */
    public ModelDef sortKey(String field) {
        if (!fields.containsKey(field)) throw new IllegalArgumentException("Unknown sort key " + field);
        this.sortField = field;
        required.add(field);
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

    /** Any signed-in user may create rows; update and delete stay with the groups (and owner, if any). */
    public ModelDef authenticatedCreate() {
        this.authenticatedCreate = true;
        return this;
    }

    /**
     * Refuses the generic {@code DELETE} route, like {@code .disableOperations(['delete'])} did. The model is then
     * removed through a dedicated operation (see {@code FeaturedCleanup}).
     */
    public ModelDef withoutDelete() {
        this.deleteDisabled = true;
        return this;
    }

    /**
     * No {@code allow.group('Admin')} rule: only the owner reaches the rows (an Admin-group list would return
     * everybody's). Admin is treated like any other signed-in user.
     */
    public ModelDef withoutAdmin() {
        this.adminAccess = false;
        return this;
    }

    /**
     * Fields no client may write, whatever their group (Amplify field-level rules that only allow read). They are set
     * by a dedicated operation, or by the server (an {@code owner} comes from the token). A body that names one is
     * refused with 403.
     */
    public ModelDef readOnlyFields(String... names) {
        for (String name : names) {
            if (!fields.containsKey(name)) throw new IllegalArgumentException("Unknown field " + name);
            readOnly.add(name);
        }
        return this;
    }

    /** Value used on create when the field is omitted, like an Amplify {@code .default(...)}. */
    public ModelDef defaultValue(String field, Object value) {
        defaults.put(field, value);
        return this;
    }

    /**
     * Extra shape check for values the field types cannot describe (nested JSON). Receives the validated fields of
     * a create, or only the changed fields of an update, and throws {@code ApiException.badRequest} when invalid.
     */
    public ModelDef validator(Consumer<Map<String, Object>> value) {
        this.validator = value;
        return this;
    }

    public String name() {
        return name;
    }

    /** Response type of the REST API. */
    public Class<? extends Record> outputType() {
        return outputType;
    }

    /** Request body type of create and update. */
    public Class<? extends ModelInput> inputType() {
        return inputType;
    }

    public String path() {
        return path;
    }

    public String keyField() {
        return keyField;
    }

    /** The sort key, or null for a model with a single-field key. */
    public String sortField() {
        return sortField;
    }

    /** The key attributes in table order: the partition key, then the sort key if there is one. */
    public List<String> keyFields() {
        return sortField == null ? List.of(keyField) : List.of(keyField, sortField);
    }

    /** True for a model whose rows are keyed by the Cognito sub of their user ({@code Profile}). */
    public boolean isKeyedByUser() {
        return keyField.equals("userId");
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

    public boolean isAuthenticatedCreate() {
        return authenticatedCreate;
    }

    public boolean isDeleteDisabled() {
        return deleteDisabled;
    }

    /** Whether the Admin group has full access (the default). */
    public boolean hasAdminAccess() {
        return adminAccess;
    }

    public Set<String> readOnly() {
        return readOnly;
    }

    public Map<String, Object> defaults() {
        return defaults;
    }

    public Consumer<Map<String, Object>> validator() {
        return validator;
    }

    /** Environment variable that carries this model's DynamoDB table name, e.g. {@code TABLE_STORE_TAG}. */
    public String tableEnvVar() {
        return "TABLE_" + name.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toUpperCase();
    }
}
