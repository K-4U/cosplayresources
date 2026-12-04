package nl.cosplayresources.backend.model.dto;

/** Links a material name used in tips to a store tag. Every field is always present in responses (null when unset). */
public record MaterialMapping(
        String id,
        String materialName,
        String tagId,
        String createdAt,
        String updatedAt) {
}
