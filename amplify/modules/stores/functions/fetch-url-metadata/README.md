# fetch-url-metadata

- **Called by**
  - the frontend, through the `fetchUrlMetadata` query (signed-in users)
  - the `feedback` Lambda, when a suggested website is accepted
- **Sending data to**
  - the website the person typed (one GET, first 200KB read); answers with its title, description and favicon URL
- **Why:** the store editor prefills the name and icon; any failure falls back to /favicon.ico.

## IAM permissions

None beyond the basic execution role (CloudWatch Logs). It only does an outbound `fetch` of the typed URL and touches no AWS resource.
