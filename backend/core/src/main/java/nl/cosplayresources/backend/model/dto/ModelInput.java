package nl.cosplayresources.backend.model.dto;

/**
 * Marker for model request bodies. The API reads these bodies as raw JSON objects (see the api module's
 * ModelInputReader) so that an update can tell an omitted field from an explicit null; the record types exist so
 * the OpenAPI document, and the TypeScript generated from it, describe the bodies exactly.
 */
public interface ModelInput {
}
