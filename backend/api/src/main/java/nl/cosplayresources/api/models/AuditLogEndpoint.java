package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.AuditLog;
import nl.cosplayresources.backend.model.dto.AuditLogInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/audit-logs")
@Tag(name = "AuditLog")
public class AuditLogEndpoint extends ModelEndpoint<AuditLog, AuditLogInput> {
    public AuditLogEndpoint() {
        super(Models.AUDIT_LOG, AuditLog.class);
    }
}
