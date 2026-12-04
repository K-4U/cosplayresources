package nl.cosplayresources.infra.constructs;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.Settings;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.dynamodb.Attribute;
import software.amazon.awscdk.services.dynamodb.AttributeType;
import software.amazon.awscdk.services.dynamodb.Billing;
import software.amazon.awscdk.services.dynamodb.GlobalSecondaryIndexPropsV2;
import software.amazon.awscdk.services.dynamodb.PointInTimeRecoverySpecification;
import software.amazon.awscdk.services.dynamodb.StreamViewType;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.iam.IGrantable;
import software.constructs.Construct;

/**
 * One DynamoDB table per model (parity checklist section 1): on-demand billing, point-in-time recovery, the
 * AuditLog indexes, the two composite-key tables (ModuleSettings, Draft) and a stream on Store for the screenshot function. The model list must match
 * {@code backend/core/.../model/Models.java}.
 */
public class Data extends Construct {

    /** Model name, partition key, optional sort key (null for most models) and indexed attributes. */
    private record TableSpec(String model, String key, String sortKey, List<String> indexes) {
        static TableSpec of(String model) {
            return new TableSpec(model, "id", null, List.of());
        }

        static TableSpec composite(String model, String key, String sortKey) {
            return new TableSpec(model, key, sortKey, List.of());
        }

        /** Same derivation as ModelDef.tableEnvVar() in the backend. */
        String envVar() {
            return "TABLE_" + model.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toUpperCase();
        }
    }

    private static final List<TableSpec> TABLES = List.of(
            new TableSpec("Profile", "userId", null, List.of()),
            TableSpec.composite("ModuleSettings", "userId", "moduleKey"),
            TableSpec.of("StoreTag"), TableSpec.of("StoreTagCategory"), TableSpec.of("TipTagCategory"),
            TableSpec.of("TipTag"), TableSpec.of("Store"), TableSpec.of("Tip"), TableSpec.of("NewsItem"),
            TableSpec.composite("Draft", "entityType", "entityId"),
            TableSpec.of("Comment"), TableSpec.of("Vote"), TableSpec.of("TipFavourite"),
            TableSpec.of("StoreFavourite"), TableSpec.of("MaterialMapping"),
            new TableSpec("AuditLog", "id", null, List.of("entityType", "actorId", "entityId", "targetUserId")),
            TableSpec.of("FeaturedCosplay"));

    /** @param settings environment name and whether data is retained */
    public record DataProps(Settings settings) {
    }

    private final Map<String, TableV2> tables = new LinkedHashMap<>();
    private final Map<String, String> environment = new LinkedHashMap<>();

    public Data(Construct scope, String id, DataProps props) {
        super(scope, id);
        Settings settings = props.settings();
        for (TableSpec spec : TABLES) {
            TableV2.Builder builder = TableV2.Builder.create(this, spec.model())
                    .tableName(settings.resourceName(spec.model()))
                    .partitionKey(stringAttribute(spec.key()))
                    .billing(Billing.onDemand())
                    .pointInTimeRecoverySpecification(PointInTimeRecoverySpecification.builder()
                            .pointInTimeRecoveryEnabled(true).build())
                    .deletionProtection(settings.prod())
                    .removalPolicy(settings.prod() ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY);
            if (spec.sortKey() != null) builder.sortKey(stringAttribute(spec.sortKey()));
            if (!spec.indexes().isEmpty()) {
                builder.globalSecondaryIndexes(spec.indexes().stream()
                        .map(field -> GlobalSecondaryIndexPropsV2.builder()
                                .indexName("by" + Character.toUpperCase(field.charAt(0)) + field.substring(1))
                                .partitionKey(stringAttribute(field))
                                .build())
                        .toList());
            }
            // New stores trigger the screenshot function through the table stream.
            if (spec.model().equals("Store")) builder.dynamoStream(StreamViewType.NEW_AND_OLD_IMAGES);
            TableV2 table = builder.build();
            tables.put(spec.model(), table);
            environment.put(spec.envVar(), table.getTableName());
        }
    }

    private static Attribute stringAttribute(String name) {
        return Attribute.builder().name(name).type(AttributeType.STRING).build();
    }

    /** The table of one model, e.g. {@code table("Store")}. */
    public TableV2 table(String model) {
        TableV2 table = tables.get(model);
        if (table == null) throw new IllegalArgumentException("No table for model " + model);
        return table;
    }

    /** Model name to table, in declaration order. */
    public Map<String, TableV2> tables() {
        return Collections.unmodifiableMap(tables);
    }

    /** {@code TABLE_<MODEL>} variables the backend reads its table names from. */
    public Map<String, String> tableEnvironment() {
        return Collections.unmodifiableMap(environment);
    }

    /** Read/write on every table and index. */
    public void grantReadWriteData(IGrantable grantee) {
        tables.values().forEach(table -> table.grantReadWriteData(grantee));
    }
}
