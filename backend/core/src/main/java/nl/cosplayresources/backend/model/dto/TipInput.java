package nl.cosplayresources.backend.model.dto;

import java.util.List;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a Tip. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record TipInput(
        String id,
        String title,
        String content,
        List<String> imageKeys,
        List<String> tagIds,
        Integer skillLevel,
        String timeRequired,
        String budgetImpact,
        Integer readingMinutes,
        List<String> requiredMaterials,
        List<String> safetyWarnings,
        Boolean published,
        String deletedAt,
        String owner) implements ModelInput {
}
