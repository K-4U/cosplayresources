package nl.cosplayresources.backend.model;

import java.util.List;

/** Value types a model field can hold. Mirrors the Amplify schema scalar types that were in use. */
public enum FieldType {
    STRING, INT, BOOL, STRING_LIST, JSON;

    /** Returns true when {@code value} (already JSON-decoded) is acceptable for this type. Null is always allowed. */
    public boolean accepts(Object value) {
        if (value == null) return true;
        return switch (this) {
            case STRING -> value instanceof String;
            case INT -> value instanceof Number n && n.doubleValue() == Math.rint(n.doubleValue());
            case BOOL -> value instanceof Boolean;
            case STRING_LIST -> value instanceof List<?> l && l.stream().allMatch(e -> e == null || e instanceof String);
            case JSON -> true;
        };
    }
}
