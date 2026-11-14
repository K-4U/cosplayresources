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
 * {@code amplify/custom-seed} did (parity section 7). File name = model name. Only flat string, number and boolean
 * values are written; the API treats a missing attribute as null.
 */
public class TagSeed extends Construct {
    private static final int TRANSACTION_LIMIT = 100;

    /**
     * @param seedDir directory with {@code <Model>.json} files
     * @param data    the tables to write to
     */
    public record TagSeedProps(String seedDir, Data data) {
    }

    public TagSeed(Construct scope, String id, TagSeedProps props) {
        super(scope, id);
        File[] files = new File(props.seedDir()).listFiles((dir, name) -> name.endsWith(".json"));
        if (files == null) return;
        Arrays.sort(files, Comparator.comparing(File::getName));
        for (File file : files) {
            String model = file.getName().replace(".json", "");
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
            JsonNode value = field.getValue();
            if (value.isTextual()) out.put(field.getKey(), Map.of("S", value.asText()));
            else if (value.isNumber()) out.put(field.getKey(), Map.of("N", value.asText()));
            else if (value.isBoolean()) out.put(field.getKey(), Map.of("BOOL", value.asBoolean()));
        });
        return out;
    }
}
