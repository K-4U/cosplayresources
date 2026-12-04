package nl.cosplayresources.backend.security;

import java.util.Map;
import nl.cosplayresources.backend.model.ModelDef;

/** Pure authorization decisions for model CRUD. No I/O, so every rule is unit-testable. */
public final class AccessPolicy {
    private AccessPolicy() {
    }

    private static boolean admin(ModelDef def, Caller caller) {
        return def.hasAdminAccess() && caller.isAdmin();
    }

    private static boolean groupCanRead(ModelDef def, Caller caller) {
        return admin(def, caller) || (caller.isModerator() && (def.isModeratorWrite() || def.isModeratorRead()));
    }

    private static boolean groupCanWrite(ModelDef def, Caller caller) {
        return admin(def, caller) || (caller.isModerator() && def.isModeratorWrite());
    }

    /** Whether the caller may see every row of the model. */
    public static boolean canReadAll(ModelDef def, Caller caller) {
        return def.isPublicRead() || groupCanRead(def, caller);
    }

    /** Whether the caller may list at all (possibly restricted to their own rows, see {@link #canReadAll}). */
    public static boolean canList(ModelDef def, Caller caller) {
        return canReadAll(def, caller) || (def.hasOwnerRule() && caller.authenticated());
    }

    public static boolean canRead(ModelDef def, Caller caller, Map<String, Object> item) {
        return canReadAll(def, caller) || (def.hasOwnerRule() && caller.owns(item.get(ModelDef.OWNER)));
    }

    public static boolean canCreate(ModelDef def, Caller caller) {
        return groupCanWrite(def, caller)
                || ((def.hasOwnerRule() || def.isAuthenticatedCreate()) && caller.authenticated());
    }

    /** Whether the caller may create rows for, or hand rows to, somebody else. */
    public static boolean canActForOthers(ModelDef def, Caller caller) {
        return groupCanWrite(def, caller);
    }

    public static boolean canModify(ModelDef def, Caller caller, Map<String, Object> existing) {
        return groupCanWrite(def, caller) || (def.hasOwnerRule() && caller.owns(existing.get(ModelDef.OWNER)));
    }
}
