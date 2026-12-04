package nl.cosplayresources.infra.constructs;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.JsonFiles;
import software.amazon.awscdk.customresources.AwsCustomResource;
import software.amazon.awscdk.customresources.AwsCustomResourcePolicy;
import software.amazon.awscdk.customresources.AwsSdkCall;
import software.amazon.awscdk.customresources.PhysicalResourceId;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.constructs.Construct;

/**
 * Writes the JSON files in {@code infra/seed/} into their tables on create and whenever a file changes, like
 * {@code amplify/custom-seed} did (parity section 7). File name = model name. Strings, numbers, booleans, nulls and
 * nested objects/lists are written.
 *
 * <p>{@code FeaturedCosplay} is demo content (its images are deployed by {@link FeaturedImages}): it is only seeded
 * when {@code demoContent} is set, which {@code Settings.demoContent()} limits to the dev environment.
 */
public class TagSeed extends Construct {
    private static final int TRANSACTION_LIMIT = 100;

    /**
     * @param seedDir     directory with {@code <Model>.json} files
     * @param data        the tables to write to
     * @param demoContent whether the demo-only models ({@link #DEMO_MODELS}) are seeded too
     */
    public record TagSeedProps(String seedDir, Data data, boolean demoContent) {
    }

    /** Models whose seed rows are demo content, never seeded outside the dev environment. */
    static final java.util.Set<String> DEMO_MODELS = java.util.Set.of("FeaturedCosplay");

    public TagSeed(Construct scope, String id, TagSeedProps props) {
        super(scope, id);
        File[] files = new File(props.seedDir()).listFiles((dir, name) -> name.endsWith(".json"));
        if (files == null) return;
        Arrays.sort(files, Comparator.comparing(File::getName));
        for (File file : files) {
            String model = file.getName().replace(".json", "");
            if (!props.demoContent() && DEMO_MODELS.contains(model)) continue;
            TableV2 table = props.data().table(model);
            List<Object> puts = new ArrayList<>();
            int chunk = 0;
            for (JsonNode item : JsonFiles.read(file.getPath())) {
                puts.add(Map.of("Put", Map.of("TableName", table.getTableName(), "Item", dynamoJson(item))));
                if (puts.size() == TRANSACTION_LIMIT) {
                    chunk(model, chunk++, table, puts);
                    puts = new ArrayList<>();
                }
            }
            if (!puts.isEmpty()) chunk(model, chunk, table, puts);
        }
    }

    private void chunk(String model, int index, TableV2 table, List<Object> puts) {
        AwsSdkCall call = AwsSdkCall.builder()
                .service("DynamoDB")
                .action("transactWriteItems")
                .parameters(Map.of("TransactItems", puts))
                .physicalResourceId(PhysicalResourceId.of(model + "_chunk_" + index))
                .build();
        // One resource per model and chunk index; ids are derived from the file name on purpose.
        AwsCustomResource.Builder.create(this, model + index)
                .onCreate(call)
                .onUpdate(call)
                .policy(AwsCustomResourcePolicy.fromStatements(List.of(PolicyStatement.Builder.create()
                        .effect(Effect.ALLOW)
                        .actions(List.of("dynamodb:PutItem"))
                        .resources(List.of(table.getTableArn()))
                        .build())))
                .installLatestAwsSdk(false)
                .build();
    }

    private static Map<String, Object> dynamoJson(JsonNode item) {
        Map<String, Object> out = new LinkedHashMap<>();
        item.properties().forEach(field -> {
            Map<String, Object> value = attributeValue(field.getValue());
            if (value != null) out.put(field.getKey(), value);
        });
        return out;
    }

    /** JSON value to a DynamoDB AttributeValue: S, N, BOOL, NULL, L or M; null for anything else. */
    private static Map<String, Object> attributeValue(JsonNode value) {
        if (value.isTextual()) return Map.of("S", value.asText());
        if (value.isNumber()) return Map.of("N", value.asText());
        if (value.isBoolean()) return Map.of("BOOL", value.asBoolean());
        if (value.isNull()) return Map.of("NULL", true);
        if (value.isArray()) {
            List<Object> items = new ArrayList<>();
            value.forEach(element -> {
                Map<String, Object> converted = attributeValue(element);
                if (converted != null) items.add(converted);
            });
            return Map.of("L", items);
        }
        if (value.isObject()) return Map.of("M", dynamoJson(value));
        return null;
    }
}
