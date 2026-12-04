package nl.cosplayresources.backend.crud;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Evaluates the Amplify-style filter objects the frontend already builds, e.g.
 * {@code {"published":{"eq":true},"or":[{"tagIds":{"contains":"a"}},{"tagIds":{"contains":"b"}}]}}.
 * Semantics follow DynamoDB filter expressions: {@code ne} is true for a missing attribute, every other
 * comparison is false for one.
 */
public final class FilterEvaluator {
    private FilterEvaluator() {
    }

    @SuppressWarnings("unchecked")
    public static boolean matches(Map<String, Object> item, Map<String, Object> filter) {
        if (filter == null || filter.isEmpty()) return true;
        for (var entry : filter.entrySet()) {
            String field = entry.getKey();
            Object condition = entry.getValue();
            boolean ok = switch (field) {
                case "and" -> asFilters(condition).stream().allMatch(f -> matches(item, f));
                case "or" -> asFilters(condition).stream().anyMatch(f -> matches(item, f));
                case "not" -> condition instanceof Map<?, ?> m && !matches(item, (Map<String, Object>) m);
                default -> matchesField(item.get(field), condition);
            };
            if (!ok) return false;
        }
        return true;
    }

    /** Top-level {@code field: {eq: "value"}} lookup, used to pick a secondary index. */
    public static String topLevelEq(Map<String, Object> filter, String field) {
        if (filter == null) return null;
        return filter.get(field) instanceof Map<?, ?> m && m.get("eq") instanceof String s ? s : null;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> asFilters(Object condition) {
        if (!(condition instanceof List<?> list) || !list.stream().allMatch(e -> e instanceof Map)) {
            throw ApiException.badRequest("and/or expect a list of filters");
        }
        return (List<Map<String, Object>>) list;
    }

    private static boolean matchesField(Object value, Object condition) {
        if (!(condition instanceof Map<?, ?> ops)) return valuesEqual(value, condition);
        for (var op : ops.entrySet()) {
            Object operand = op.getValue();
            boolean ok = switch (String.valueOf(op.getKey())) {
                case "eq" -> valuesEqual(value, operand);
                case "ne" -> !valuesEqual(value, operand);
                case "contains" -> contains(value, operand);
                case "notContains" -> value != null && !contains(value, operand);
                case "beginsWith" -> value instanceof String s && operand instanceof String p && s.startsWith(p);
                case "attributeExists" -> (value != null) == Boolean.TRUE.equals(operand);
                case "gt" -> compare(value, operand) != null && compare(value, operand) > 0;
                case "ge" -> compare(value, operand) != null && compare(value, operand) >= 0;
                case "lt" -> compare(value, operand) != null && compare(value, operand) < 0;
                case "le" -> compare(value, operand) != null && compare(value, operand) <= 0;
                default -> throw ApiException.badRequest("Unsupported filter operator: " + op.getKey());
            };
            if (!ok) return false;
        }
        return true;
    }

    private static boolean contains(Object value, Object operand) {
        if (value instanceof List<?> list) return list.stream().anyMatch(e -> valuesEqual(e, operand));
        return value instanceof String s && operand instanceof String needle && s.contains(needle);
    }

    private static boolean valuesEqual(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) return x.doubleValue() == y.doubleValue();
        return Objects.equals(a, b);
    }

    private static Integer compare(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) return Double.compare(x.doubleValue(), y.doubleValue());
        if (a instanceof String x && b instanceof String y) return x.compareTo(y);
        return null;
    }
}
