package nl.cosplayresources.backend.model.dto;

import java.util.List;

/** A crafting tip. Soft-deleted by setting deletedAt. Every field is always present in responses (null when unset). */
public record Tip(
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
        String owner,
        String createdAt,
        String updatedAt) {
}
