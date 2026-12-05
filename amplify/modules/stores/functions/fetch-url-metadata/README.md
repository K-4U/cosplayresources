# fetch-url-metadata

- **Called by** the frontend through the `fetchUrlMetadata` query (signed-in users), and by the feedback Lambda when a suggested website is accepted.
- **Sending data to** the website the person typed (one GET, first 200KB read); answers with its title, description and favicon URL.
- **Why:** the store editor prefills the name and icon; any failure falls back to /favicon.ico.
