package nl.cosplayresources.backend.store;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.QueryResponse;
import software.amazon.awssdk.services.dynamodb.model.ReturnValue;
import software.amazon.awssdk.services.dynamodb.model.ScanResponse;

/** {@link ItemStore} backed by the DynamoDB low-level client. */
public final class DynamoItemStore implements ItemStore {
    private final DynamoDbClient dynamo;

    public DynamoItemStore(DynamoDbClient dynamo) {
        this.dynamo = dynamo;
    }

    @Override
    public Optional<Map<String, Object>> get(String table, String keyField, String key) {
        var response = dynamo.getItem(b -> b.tableName(table).key(Map.of(keyField, AttributeValue.fromS(key))));
        return response.hasItem() && !response.item().isEmpty() ? Optional.of(fromAttributes(response.item()))
                : Optional.empty();
    }

    @Override
    public void put(String table, Map<String, Object> item) {
        dynamo.putItem(b -> b.tableName(table).item(toAttributes(item)));
    }

    @Override
    public boolean putIfAbsent(String table, String keyField, Map<String, Object> item) {
        try {
            dynamo.putItem(b -> b.tableName(table).item(toAttributes(item))
                    .conditionExpression("attribute_not_exists(#k)")
                    .expressionAttributeNames(Map.of("#k", keyField)));
            return true;
        } catch (ConditionalCheckFailedException e) {
            return false;
        }
    }

    @Override
    public Optional<Map<String, Object>> delete(String table, String keyField, String key) {
        var response = dynamo.deleteItem(b -> b.tableName(table)
                .key(Map.of(keyField, AttributeValue.fromS(key)))
                .returnValues(ReturnValue.ALL_OLD));
        return response.hasAttributes() && !response.attributes().isEmpty()
                ? Optional.of(fromAttributes(response.attributes())) : Optional.empty();
    }

    @Override
    public Page scan(String table, Map<String, Object> startKey, int pageSize) {
        ScanResponse response = dynamo.scan(b -> {
            b.tableName(table).limit(pageSize);
            if (startKey != null) b.exclusiveStartKey(toAttributes(startKey));
        });
        return page(response.items(), response.hasLastEvaluatedKey() ? response.lastEvaluatedKey() : null);
    }

    @Override
    public Page queryIndex(String table, String index, String field, String value, Map<String, Object> startKey,
            int pageSize) {
        QueryResponse response = dynamo.query(b -> {
            b.tableName(table).indexName(index).limit(pageSize)
                    .keyConditionExpression("#f = :v")
                    .expressionAttributeNames(Map.of("#f", field))
                    .expressionAttributeValues(Map.of(":v", AttributeValue.fromS(value)));
            if (startKey != null) b.exclusiveStartKey(toAttributes(startKey));
        });
        return page(response.items(), response.hasLastEvaluatedKey() ? response.lastEvaluatedKey() : null);
    }

    private static Page page(List<Map<String, AttributeValue>> items, Map<String, AttributeValue> lastKey) {
        List<Map<String, Object>> converted = new ArrayList<>(items.size());
        for (var item : items) converted.add(fromAttributes(item));
        return new Page(converted, lastKey == null || lastKey.isEmpty() ? null : fromAttributes(lastKey));
    }

    public static Map<String, AttributeValue> toAttributes(Map<String, Object> item) {
        Map<String, AttributeValue> out = new LinkedHashMap<>();
        item.forEach((k, v) -> out.put(k, toAttribute(v)));
        return out;
    }

    @SuppressWarnings("unchecked")
    static AttributeValue toAttribute(Object value) {
        if (value == null) return AttributeValue.fromNul(true);
        if (value instanceof String s) return AttributeValue.fromS(s);
        if (value instanceof Boolean b) return AttributeValue.fromBool(b);
        if (value instanceof Number n) return AttributeValue.fromN(new BigDecimal(n.toString()).toPlainString());
        if (value instanceof List<?> l) return AttributeValue.fromL(l.stream().map(DynamoItemStore::toAttribute).toList());
        if (value instanceof Map<?, ?> m) return AttributeValue.fromM(toAttributes((Map<String, Object>) m));
        throw new IllegalArgumentException("Unsupported value type: " + value.getClass());
    }

    public static Map<String, Object> fromAttributes(Map<String, AttributeValue> item) {
        Map<String, Object> out = new LinkedHashMap<>();
        item.forEach((k, v) -> out.put(k, fromAttribute(v)));
        return out;
    }

    static Object fromAttribute(AttributeValue v) {
        if (v.s() != null) return v.s();
        if (v.n() != null) return number(v.n());
        if (v.bool() != null) return v.bool();
        if (Boolean.TRUE.equals(v.nul())) return null;
        if (v.hasL()) return new ArrayList<>(v.l().stream().map(DynamoItemStore::fromAttribute).toList());
        if (v.hasM()) return fromAttributes(v.m());
        if (v.hasSs()) return new ArrayList<Object>(v.ss());
        if (v.hasNs()) return new ArrayList<>(v.ns().stream().map(DynamoItemStore::number).toList());
        return null;
    }

    private static Object number(String n) {
        BigDecimal d = new BigDecimal(n);
        return d.stripTrailingZeros().scale() <= 0 ? (Object) d.longValueExact() : (Object) d.doubleValue();
    }
}
