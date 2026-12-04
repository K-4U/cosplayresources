package nl.cosplayresources.backend.ops;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.security.Caller;
import nl.cosplayresources.backend.store.ItemStore;

/**
 * softDeleteComment(id, reason?): the ONLY way to delete a comment (raw delete is disabled on the model, and clients
 * cannot write {@code deleted} or {@code owner}). One transaction writes the audit row (original author, original
 * text, who deleted it, optional moderator reason) and anonymises the comment, so either both happen or neither does.
 * Idempotent: an already deleted comment returns true without a second audit row. Ported from
 * {@code amplify/functions/soft-delete-comment}.
 */
public final class CommentSoftDelete {
    public static final int MAX_REASON_LENGTH = 500;
    private static final int MAX_ID_LENGTH = 128;

    private final ItemStore store;
    private final String commentTable;
    private final String auditTable;
    private final Clock clock;

    public CommentSoftDelete(ItemStore store, String commentTable, String auditTable, Clock clock) {
        this.store = store;
        this.commentTable = commentTable;
        this.auditTable = auditTable;
        this.clock = clock;
    }

    public boolean softDelete(Caller caller, String id, String reason) {
        if (!caller.authenticated()) throw ApiException.unauthorized();
        if (id == null || id.isEmpty() || id.length() > MAX_ID_LENGTH) throw ApiException.badRequest("Invalid id");

        Map<String, Object> item = store.get(commentTable, "id", id).orElseThrow(() -> ApiException.notFound("Comment"));
        if (Boolean.TRUE.equals(item.get("deleted"))) return true;

        String authorId = item.get("owner") instanceof String s && !s.isEmpty() ? s : null;
        boolean isAuthor = caller.owns(authorId);
        if (!isAuthor && !caller.isAdmin() && !caller.isModerator()) {
            throw ApiException.forbidden("not_author_or_moderator", id);
        }

        // A reason only makes sense when someone else's comment is removed.
        String cleanReason = "";
        if (!isAuthor && reason != null) {
            String trimmed = reason.strip();
            cleanReason = trimmed.length() > MAX_REASON_LENGTH ? trimmed.substring(0, MAX_REASON_LENGTH) : trimmed;
        }
        String content = item.get("content") instanceof String c ? c : "";
        String path = entityPath(id, item);
        String now = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS).toString();

        Map<String, Object> audit = new LinkedHashMap<>();
        audit.put("id", UUID.randomUUID().toString());
        audit.put("actorId", caller.sub());
        audit.put("actorName", AuditLogger.actorName(caller));
        audit.put("entityType", "Comment");
        audit.put("entityId", id);
        audit.put("action", "soft_delete");
        if (authorId != null) audit.put("targetUserId", authorId);
        if (path != null) audit.put("entityPath", path);
        if (!content.isEmpty()) {
            audit.put("oldValue", content.length() > AuditLogger.MAX_VALUE
                    ? content.substring(0, AuditLogger.MAX_VALUE) : content);
        }
        if (!cleanReason.isEmpty()) audit.put("reason", cleanReason);
        audit.put("createdAt", now);
        audit.put("updatedAt", now);

        Map<String, Object> anonymised = new LinkedHashMap<>(item);
        anonymised.put("content", "");
        anonymised.put("deleted", true);
        anonymised.put("updatedAt", now);
        anonymised.remove("owner");
        anonymised.remove("commentType");

        // The guard fields make the write fail when the comment changed hands or was edited since it was read.
        boolean done = store.createAndReplace(auditTable, List.of("id"), audit, commentTable, List.of("id"),
                anonymised, item, List.of("owner", "deleted", "updatedAt"));
        if (!done) throw ApiException.conflict("The comment changed while it was being deleted, try again");
        return true;
    }

    /** Where a comment lives in the app, so moderators can jump to it from the audit trail. */
    private static String entityPath(String commentId, Map<String, Object> item) {
        String parent = null;
        if (item.get("storeId") instanceof String s && !s.isEmpty()) parent = "stores/" + s;
        else if (item.get("tipId") instanceof String s && !s.isEmpty()) parent = "tips/" + s;
        else if (item.get("newsItemId") instanceof String s && !s.isEmpty()) parent = "news/" + s;
        return parent == null ? null : "/" + parent + "#comment-" + commentId;
    }
}
