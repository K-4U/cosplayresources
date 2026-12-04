package nl.cosplayresources.backend.model.dto;

import java.util.List;

/** A shop. Soft-deleted by setting deletedAt. Every field is always present in responses (null when unset). */
public record Store(
        String id,
        String name,
        String url,
        String description,
        List<String> tagIds,
        String screenshotKey,
        String screenshotFailedAt,
        String faviconUrl,
        String priceRange,
        String shippingTime,
        List<String> shipFrom,
        List<String> paymentMethods,
        List<String> customerServiceLanguages,
        Boolean published,
        String deletedAt,
        String owner,
        String createdAt,
        String updatedAt) {
}
