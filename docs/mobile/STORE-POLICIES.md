# Store policies: checklist for the mobile app

> **UNVERIFIED. Check the official store pages before submission.** The rules below were not read from the official pages in full. Do not treat this file as a compliance statement.

Status: **prepared, not submitted.** No developer account exists and nothing has been submitted. Opening an Apple Developer or Google Play account costs money, so it is an owner stop gate (CLAUDE.md section 6, and the owner's $0 rule).

**How far to trust this page.** The rules below come from the store pages listed at the end. I found those pages by search but did **not** read their full text in this session. Treat every rule here as a pointer to verify on the official page before submission, not as a verified summary. Store rules change often. Nothing here is a ruling that the app will pass review.

## 1. What the store reviewers will look at, and where the app stands

| Topic | What the store asks for | State of the app today |
|---|---|---|
| Account deletion | Apple (guideline 5.1.1(v)) and Google Play both require an app that lets people create an account to let them start deleting it from inside the app. | Partly. Home has "Delete my account", which opens the website's security settings. The website flow exists (Phase 5/7 security settings). Whether opening the website counts as "within the app" is something to confirm on Apple's page. Google asks for a web link to the deletion request too. |
| Privacy policy | A public privacy policy URL, and a link inside the app. | **Not written.** Needs the owner and legal review. No policy page exists yet. |
| Data disclosure | Apple "App privacy details" (nutrition labels) and the Google Play "Data safety" form must list the data collected and why. | Not filled in (needs the accounts). Data collected: email and name (account), financial records the user enters, receipt photos, device push token (stored only, nothing is sent), session tokens. No ads, no tracking SDKs, no data sold. Re-check this list when anything is added. |
| Permission purpose strings | Apple rejects vague camera and Face ID strings (guideline 5.1.1). | Set in `app.json`: camera "only when you choose to photograph a receipt", Face ID "to unlock the app". Photo library permission is switched off. |
| Sign-in options | Apple's guideline 4.8 asks for an equivalent privacy-preserving sign-in when an app offers third-party social sign-in. | The app has email and password only. Do not add Google or Apple sign-in without re-reading 4.8. |
| Payments | Apple and Google restrict taking payment for digital goods inside the app. | The app takes no payment and shows no price or upgrade button. Subscriptions are bought on the website only. Do not add in-app purchase links without reading the rules on external purchase links. |
| Financial apps | Both stores have extra rules for apps that offer financial services or regulated activity. | NorthLedger is recordkeeping and reporting. It is not a bank, lender, payment app or tax-filing engine. Describe it that way in the store listing, and make no claim of CRA approval or compliance. |
| Encryption export | Apple asks whether the app uses encryption (export compliance). | The app uses HTTPS and AES for local storage. Answer the export question when submitting (set `ITSAppUsesNonExemptEncryption` in the iOS config after checking the answer). |
| Review access | Reviewers need a working login. | Needs a seeded demo account on a **non-production** project with fake data only. Seed data must never reach production (CLAUDE.md rule 10.8). |
| Content and honesty | Listing text and screenshots must match what the app does. | Show only built screens. Not built: invoices, GPS trips, push messages, bank sync. Do not show them. |

## 2. Before any submission (all need the owner)

1. Owner approves spending, if any (an Apple Developer Program fee, a Google Play fee). Under the $0 rule this does not happen without explicit permission.
2. Write and publish the privacy policy and terms (needs legal review). Add the URLs to the app and the listing.
3. Run the app on real iOS and Android devices. It has not been run on a device yet.
4. Screen-reader and large-text check on both platforms.
5. Fill in Apple privacy labels and the Google Data safety form from the table above.
6. Set up the EAS build profile (a free tier exists, but accounts are needed) and signing credentials.
7. Prepare a demo account for reviewers (non-production data only).

## 3. Sources to read before submitting

- Apple, [account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app) and [guideline 5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
- Apple, [purpose strings](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-purpose-strings)
- Apple, [App privacy details](https://developer.apple.com/support/app-privacy-on-the-app-store)
- Google Play, [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111)
- Apple App Review Guidelines (sections 3.1, 4.8, 5.1) and Google Play Developer Program Policy (financial services, user data): not opened in this session, read them in full.
