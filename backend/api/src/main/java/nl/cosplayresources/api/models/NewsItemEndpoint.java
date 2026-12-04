package nl.cosplayresources.api.models;

import jakarta.ws.rs.Path;
import nl.cosplayresources.backend.model.Models;
import nl.cosplayresources.backend.model.dto.NewsItem;
import nl.cosplayresources.backend.model.dto.NewsItemInput;
import org.eclipse.microprofile.openapi.annotations.tags.Tag;

@Path("/api/news-items")
@Tag(name = "NewsItem")
public class NewsItemEndpoint extends ModelEndpoint<NewsItem, NewsItemInput> {
    public NewsItemEndpoint() {
        super(Models.NEWS_ITEM, NewsItem.class);
    }
}
