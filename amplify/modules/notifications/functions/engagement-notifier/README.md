# engagement-notifier

- **Called by** the streams of Vote (INSERT, MODIFY), TipFavourite, StoreFavourite and FeaturedCosplay.
- **Sending data to** the notification bus (EventBridge) through `notify()`: upvote and favourite milestones and 'you were featured'.
- **Why:** the browser writes those rows through AppSync, so the streams see every one. Only reads tables.
