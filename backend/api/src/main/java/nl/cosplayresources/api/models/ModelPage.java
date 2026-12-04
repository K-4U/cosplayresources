package nl.cosplayresources.api.models;

import java.util.List;

/**
 * One page of a model list. {@code nextToken} is null on the last page.
 *
 * @param <T> model record
 */
public record ModelPage<T>(List<T> items, String nextToken) {
}
