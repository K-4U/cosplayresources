# search

- **Called by** the frontend through the search query (guests with the API key, signed-in users with a bigger limit).
- **Sending data to** nothing but its answer: reads Tip, Store, NewsItem, Profile, tag and Location tables, and counts searches per user or IP in a rate-limit table.
- **Why:** one tantivy index (Python) across tips, stores, profiles and news; drafts and comments are never searched.
