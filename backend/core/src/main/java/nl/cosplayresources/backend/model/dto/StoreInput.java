package nl.cosplayresources.backend.model.dto;

import java.util.List;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/**
 * Request body for creating or updating a Store. Leave {@code id} out to get a generated one.
 * On update, only the fields present are changed and an explicit {@code null} clears a field.
 */
public record StoreInput(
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
        String owner) implements ModelInput {
}
