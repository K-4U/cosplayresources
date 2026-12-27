# link-preview

- **Called by**
  - Amplify Hosting (a 200 proxy rewrite of `/tips/<id>`, `/stores/<id>`, `/news/<id>`, `/profile/<username>`, production only), through its Function URL
- **Sending data to**
  - nobody: reads the Tip, Store, NewsItem and Profile tables and the site's own `/index.html`, answers that HTML with the page's og:/twitter: tags
- **Why:** crawlers of chat apps and social sites do not run JavaScript; spec in `brainstorms/2026-12-06-social-link-previews.md`.

## IAM permissions

| IAM action | Resource | Why |
| --- | --- | --- |
| `dynamodb:GetItem` (`grantReadData`) | Tip, Store, NewsItem tables | `dynamo.get` by id (eventually consistent) for the tip, store or news preview. |
| `dynamodb:Query` on the `profilesByUsername` index (`grantReadData`) | Profile table | `dynamo.query` by `username`, limit 1, to find a profile by username. |
| `dynamodb:Scan` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:BatchGetItem` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:ConditionCheckItem` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:DescribeTable` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetRecords` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |
| `dynamodb:GetShardIterator` (`grantReadData`) | Same four tables and their `/index/*` | Part of `grantReadData`; the handler does not call it |

The Function URL (`authType: NONE`, public on purpose) adds a resource-based permission on the function, not an IAM role action. The `/index.html` fetch is plain HTTPS.
