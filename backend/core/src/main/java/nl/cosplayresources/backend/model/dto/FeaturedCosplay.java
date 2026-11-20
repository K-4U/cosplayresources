package nl.cosplayresources.backend.model.dto;

/**
 * A photo featured on the home page. {@code imageVersion} names the live image (variants live at
 * {@code featured/resized/{480|960|1600}/{id}/{imageVersion}.webp}); it is set by the resize Lambda once the upload
 * in {@code pendingUpload} has been processed. Removed through the cleanup operation, never by a plain delete.
 */
public record FeaturedCosplay(
        String id,
        String imageVersion,
        Integer imageWidth,
        Integer imageHeight,
        Object pendingUpload,
        String altText,
        String instagramPostUrl,
        String character,
        String event,
        Integer year,
        Boolean active,
        Integer sortOrder,
        Object cosplayer,
        Object photographer,
        String createdAt,
        String updatedAt) {
}
