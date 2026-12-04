# Legal pages: starter drafts (English)
Date: 2026-12-04 · Status: DRAFT, not legal advice. Have a privacy lawyer or at least a careful second read check every section before launch.
Marks: `[fill in]` = you must supply it · `(L)` = wording or claim a lawyer should confirm · `(verify)` = check against how the product really behaves.
Facts below come from the repo as of 2026-12-04 (Cognito sign-up, SES mail in eu-central-1, Sentry on prod, CloudWatch RUM planned, no account-deletion feature yet). If a fact changes, change the page.
A Dutch version (NL) is needed too: the interface is EN + NL, so each page needs both. Write EN first, translate after the wording is settled.

---

## 1. Privacy statement

**Who is responsible**
Cosplay Resources is run by [your full name], a private individual in the Netherlands. I decide what happens with your data, which makes me the "controller" under the GDPR (AVG). (L: an individual running a site that is not purely personal may still be a controller with full duties.)
Questions or requests: info@cosplayresources.nl

**What I collect, and why**

| What | When | Why | Basis (L) |
|---|---|---|---|
| Email address, username, password (stored hashed by AWS Cognito, I never see it), nickname, pronouns, optional avatar | When you create an account | To run your account and let you sign in | Agreement (you asked for an account) |
| Sign-in through Google or Outlook: the identity those providers share with us (your email and name) | When you choose social login | Same as above | Agreement |
| What you post: stores, tips, comments, votes, favourites, photos | When you contribute | To show it to the community | Agreement |
| Emails from the site (verification, password reset, "your password was changed") | When you trigger them | Account security | Agreement / legitimate interest |
| Error and performance reports: what went wrong, which page, browser type, your user ID, username and role if you are signed in | When something breaks in the app | To find and fix bugs | Legitimate interest (L) |
| Page views and page speed, counted in aggregate through AWS CloudWatch RUM with cookies turned off | When you open a page | To see which pages are used and how fast they load | Legitimate interest (L) (verify: RUM is not live yet) |

I do not run ads, I do not sell data, and I do not build advertising profiles.

**What I do not collect:** no tracking cookies, no Google Analytics, no session recordings (verify: Sentry Replay must be switched off first).

**Where your data lives and who touches it**
- Amazon Web Services (hosting, sign-in, storage, email): data is stored in the EU (Frankfurt, eu-central-1 for email) (verify: confirm the region of the Amplify app, Cognito and S3).
- Sentry (error reports): [fill in: Sentry data region, EU or US] (verify). I have / will sign a data processing agreement with each processor (L).
- Google and Microsoft: only if you choose to sign in with them.
- Embedded content from YouTube, Instagram and similar sites is only loaded after you click it. Then the provider's own privacy rules apply.

**Photos you or I upload**
Photo metadata, including location if present, is kept in the public copies of featured photos. Strip location data from photos before you send them. (This mirrors the hint already shown in the upload form.)

**How long I keep it**
Account data until you delete your account or ask me to. Error reports [fill in: e.g. 90 days] (verify Sentry retention). RUM data 30 days (AWS default). Server logs [fill in].

**Your rights**
You can ask to see, correct, export or delete your data, object to processing, or withdraw consent at any time: info@cosplayresources.nl. I answer within one month. You can also complain to the Dutch data protection authority, the Autoriteit Persoonsgegevens. (Note: there is no self-service "delete my account" in the app yet; until there is, this is email only.)

**Children**
The site is not meant for children under [fill in: 13 / 16] (L).

**Changes**
I will update this page when things change and show the date here: [date].

---

## 2. Cookies & storage

*This site does not use advertising or tracking cookies. Here is exactly what it stores on your device.*

| What | Where | Why | Needs consent? |
|---|---|---|---|
| Sign-in session (tokens from AWS Cognito/Amplify) | Browser storage (localStorage) | Keeps you signed in | No, strictly necessary for what you asked for |
| Your language, theme and list-view preferences | Browser storage | Remembers your choices | No, strictly necessary / functional (L) |
| A one-time "check your preferences" flag after signup | Session storage | Shows a hint once | No, functional |
| Your choice per embed provider (e.g. "always load YouTube") | Browser storage | Remembers that you agreed | No, it only stores your own choice (L) |
| Error monitoring (Sentry): a trace identifier for the current tab session | Session storage | Connects an error to the page where it happened | Low-impact quality measurement (L) |

**What is measured:** errors and page speed, and how many times pages are opened. No cookies, no cross-site tracking, no advertising.

**Embedded content:** tips can contain videos or posts from other sites. Nothing from those sites loads until you click "Load". Once loaded, that site may set its own cookies. You can change your choices or switch a provider off again at any time under **Privacy settings** at the bottom of every page.

(L: the Dutch rule is art. 11.7a Telecommunicatiewet; consent is not required for strictly necessary storage or for low-impact measurement of your own service, but the line is for the lawyer to confirm, particularly for the Sentry session key and RUM.)

---

## 3. Terms of use and community rules

**Short version:** be kind, post only what is yours or free to share, and keep it about cosplay.

**Using the site**
- You can read everything without an account. You need an account to post, vote or comment.
- You are responsible for your account and for what you post with it.
- Posts must be in English so the whole community can read them (the interface itself is EN and NL).

**What you may post**
- Your own writing and photos, or material you have permission to share. You keep ownership of what you post.
- By posting you let Cosplay Resources show, store and (where needed) resize it on the site, and let other members read it. (L: licence wording.)
- No hate, harassment, spam, adult content involving real people without their consent, personal data of others, or anything illegal.
- Do not post photos of people (including cosplayers) who did not agree to it. (Featured cosplayer photos are placed by staff, with consent handled by the admin outside the app.)
- Store and tip listings are community opinions. I do not check every store, price or technique and I am not responsible for what you buy or make based on them. Craft tips can involve heat, tools and chemicals: use your own judgement and take care.

**Removing content and accounts**
- Moderators and admins can edit or remove posts, and admins can suspend accounts that break these rules. (verify: who can do what in the admin area today.)
- To report content or ask for a takedown, email info@cosplayresources.nl with the link and the reason. I will look at it as soon as I can and without delay for clearly illegal content. (L: notice-and-takedown process under the EU Digital Services Act.)
- You can ask me to delete your account at any time (email until the app has a delete button).

**Liability**
The site is offered as is, by one person, for free. I do not promise it is always online or error-free, and I am not liable for indirect damage, to the extent the law allows. (L: limits on liability cannot exclude what Dutch consumer law protects.)

**Changes and law**
I may update these terms; important changes will be announced on the site. Dutch law applies. Date: [date].

---

## 4. About / who runs this

**Cosplay Resources** is a community hub for cosplayers: a vetted database of stores for materials, wigs, lenses, fabric and tools, plus tips and guides written by cosplayers, news, and featured cosplayers.

It is run by [your name or nickname], a [cosplayer / maker, your own words] in the Netherlands, as a hobby project. [One or two sentences in your own voice: why you built it.]

It is built by the people who use it: add a store, write a tip, or report a broken link, and the whole community benefits.

**Contact:** info@cosplayresources.nl · Instagram: [@cosplayresources.nl](https://www.instagram.com/cosplayresources.nl/)
Found a bug or have an idea? Open an issue on GitHub: [fill in: repository link].

(L: as a private individual you may need to show your name and address in the site's contact details. Dutch Civil Code art. 3:15d asks service providers to be identifiable; it is not verified here whether it applies to a free hobby site. Ask the lawyer, or consider a KvK registration or a postal address.)

---

## Open items before any of this goes live
1. Your name and how you want to be identified (individual operator).
2. Sentry data region + DPA; AWS region of Amplify, Cognito and S3 (verify).
3. Turn off Sentry Replay and profiling, then switch RUM on with cookies disabled, so the pages stay true.
4. Retention periods (error reports, server logs).
5. Minimum age.
6. Self-service account deletion (GDPR erasure is email-only today).
7. NL translation of all four pages.
8. Lawyer review of every (L) mark.
