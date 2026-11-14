package nl.cosplayresources.backend.account;

import java.util.List;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AttributeType;

/** Small helpers for reading Cognito attribute lists. */
public final class CognitoAttributes {
    public static final String PASSWORD_SET_AT = "custom:passwordSetAt";

    private CognitoAttributes() {
    }

    public static String value(List<AttributeType> attributes, String name) {
        if (attributes == null) return null;
        return attributes.stream().filter(a -> name.equals(a.name())).map(AttributeType::value).findFirst().orElse(null);
    }

    public static boolean hasPasswordSet(List<AttributeType> attributes) {
        String value = value(attributes, PASSWORD_SET_AT);
        return value != null && !value.isEmpty();
    }

    /** Quotes a value for a Cognito {@code ListUsers} filter expression. */
    public static String filter(String attribute, String value) {
        return attribute + " = \"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
