# link-preview

- **Called by** Amplify Hosting (a 200 proxy rewrite of `/tips/<id>`, `/stores/<id>`, `/news/<id>`, `/profile/<username>`, production only) through its Function URL.
- **Sending data to** nobody: reads the Tip, Store, NewsItem and Profile tables and the site's own `/index.html`, answers that HTML with the page's og:/twitter: tags.
- **Why:** crawlers of chat apps and social sites do not run JavaScript; spec in `brainstorms/2026-12-06-social-link-previews.md`.
