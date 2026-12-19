# Lyfos Vault: App Store + Google Play listing

Source of truth for the store text. Update here, then copy into App Store Connect and Play Console.
Rewritten 2026-12-19 for the native launch (iOS and Android together).

Facts applied (decided by Signor): store name "Lyfos Vault"; publisher Ganura Labs; bundle id and package `in.ganura.lyfos`; Vault is a ONE-TIME purchase (not a subscription) with a free tier of 11 entries; in-app purchase product id `in.ganura.lyfos.vault` (non-consumable); one purchase unlocks the web app and both mobile apps on the same account. Store prices are set in App Store Connect and Play Console. Do not mention the web price or link to web checkout inside the store text or the app.

Character counts were machine-verified 2026-12-19 (all within store limits; full description 2,747 of 4,000). Re-check after any edit. Re-run for each string:
`python3 -c "import sys; print(len(sys.argv[1]))" "<string>"`

---

## 1. Names and short text

| Field | Limit | Text | Count (hand) |
|---|---|---|---|
| App Store name | 30 | `Lyfos Vault` | 11 |
| App Store subtitle | 30 | `Private vault for your family` | 29 |
| Play title | 30 | `Lyfos Vault: Family Records` | 27 |
| Play short description | 80 | `Zero-knowledge vault for family records, with trusted people to release it.` | 75 |
| App Store promotional text | 170 | `Your passwords, IDs, policies and accounts, encrypted on your device. Name trusted people who can release them to your family, only if the time ever comes.` | 155 |
| App Store keywords | 100 | `vault,family,legacy,nominee,encrypted,passwords,documents,net worth,balance sheet,inheritance,will` | 98 |

Publisher / developer name: Ganura Labs. On-device name (home screen): `Lyfos`.

NEEDS SIGNOR: confirm the Play title "Lyfos Vault: Family Records" or prefer plain "Lyfos Vault".

## 2. Full description (both stores, 4000 max; this text is 2,747)

```
Lyfos Vault keeps the records your family would need if something happened to you: passwords, IDs, insurance policies, bank and investment details, locker and property papers. Everything is encrypted on your phone before it is saved. Lyfos cannot read it.

WHAT YOU GET

- A private vault. Add records and scan documents with the camera. They are encrypted on your device, then synced to your other devices.
- A recovery phrase. You get a phrase when you create your vault. It is the way back in if you lose your phone. Keep it somewhere safe.
- Face ID or fingerprint unlock. The vault opens in a tap and locks itself when you step away.
- Offline reading. Your records stay readable with no signal.
- A balance sheet. List accounts, investments, property and loans, then update the numbers each month and watch net worth over time.
- A Circle of Trust. Choose up to five people to be key holders. Each holds one encrypted piece of your vault key. No single person, and not Lyfos, can open your vault alone.
- Release, with a safety hold. If something happens to you, your nominee starts a release request and your key holders respond. Before anything is released there is a waiting period during which you are alerted and can stop it. If you are fine, one tap cancels.

HOW SECURITY WORKS, IN PLAIN WORDS

Lyfos uses zero-knowledge encryption. Your records are encrypted on your device with a key made from your passphrase. Our servers store only the encrypted data. We never receive your passphrase, your keys or your plain records, so we cannot read your vault or hand it over in readable form. We do see the details needed to run the service, such as your email address, your key holders' contact details and when release events happen.

The trade-off is real: if you lose both your passphrase and your recovery phrase, and your key holders cannot help, nobody can recover your vault, including us.

FREE AND VAULT

Free: store up to 11 entries, with encrypted sync across your devices and a recovery phrase.

Vault is a one-time purchase, not a subscription. It unlocks unlimited entries, the balance sheet, the Circle of Trust and release. One purchase works on the Lyfos web app and on both phone apps when you sign in with the same account. Restore Purchases is in Settings.

YOUR DATA IS YOURS

Export your encrypted vault at any time. You can delete your account and data from Settings.

Security model: https://lyfos.in/security/
Privacy Policy: https://app.lyfos.in/legal/privacy.html
Terms of Service: https://app.lyfos.in/legal/terms.html
Product Disclaimer: https://app.lyfos.in/legal/product-disclaimer.html

Lyfos Vault is a tool for organising and sharing records. It is not legal, tax or financial advice, and it is not a will.
```

NEEDS SIGNOR: confirm these description claims are true in the shipped 1.0 build before submission: (a) up to five key holders; (b) offline reading; (c) camera scan; (d) the release hold is cancellable by the owner and the owner is alerted; (e) the hold length. Earlier internal text says 14 days and a "3 of 5" threshold, and I deliberately left both numbers out of the store text until confirmed. (f) export and in-app account deletion exist in the build (plan says they exist in code).
NEEDS SIGNOR: "SMS / WhatsApp release alerts" from the old draft were removed because they are not confirmed for 1.0. Add back only if live.
NEEDS SIGNOR: legal sign-off on the line "not legal, tax or financial advice, and not a will".

## 3. What's new (version 1.0)

```
First release of Lyfos Vault for iPhone and Android. Create an encrypted vault, scan and store your records, name your Circle of Trust, set up release with a safety hold, and track your balance sheet. Free for up to 11 entries.
```

## 4. Category and age rating

- iOS primary: Finance. Secondary: Productivity.
- Play category: Finance. (NEEDS SIGNOR: Productivity is the alternative; pick one.)
- Apple age rating questionnaire (2025 format): answer None/No for violence, sexual content, profanity, gambling, horror, alcohol/drugs, medical advice, contests, unrestricted web access, user-generated content shared with others. Expected result: 4+. The old draft said 17+ because of death-related language; the questionnaire does not ask about that, and the app has no graphic content, so 17+ is not supported by the answers.
- Google Play (IARC questionnaire): answer No to all content questions. Expected result: Everyone.
- NEEDS SIGNOR: confirm 4+ / Everyone (or choose a higher rating on purpose).

## 5. App Store privacy nutrition label

Tracking: No. Lyfos does not track users across other companies' apps or sites. No ATT prompt. No advertising SDKs.

| Data type | Collected? | Linked to user | Used for | Reason |
|---|---|---|---|---|
| Contact info: email address | Yes | Yes | App functionality | Needed to sign in and send account and release emails |
| Contact info: key holder name/email entered by the user | Yes | Yes | App functionality | The user adds key holders so invites and release alerts can be sent |
| Identifiers: user ID | Yes | Yes | App functionality | Account id ties the vault and purchase to the account |
| Identifiers: device ID / push token | Yes | Yes | App functionality | Needed to deliver push notifications |
| Purchases: purchase history | Yes | Yes | App functionality | Needed to unlock Vault on the account and restore it |
| User content: encrypted vault data | Yes (as unreadable ciphertext) | Yes | App functionality | Encrypted blobs are stored on our servers to sync devices; we cannot read them |
| Financial info, health, location, contacts book, photos library, browsing history, search history | No | n/a | n/a | Not collected. Documents the user scans are encrypted on device first and counted under the ciphertext row |
| Diagnostics (crash data) | NEEDS SIGNOR | n/a | n/a | Answer Yes only if the mobile build ships a crash reporter (the web uses Sentry). Not confirmed for mobile |
| Usage data / analytics | NEEDS SIGNOR | n/a | n/a | Answer No if the mobile build has no analytics. Web uses Plausible; mobile is not confirmed |

NEEDS SIGNOR: Apple's rules let a developer omit data it cannot read only in narrow cases. The safe choice, used above, is to declare the encrypted blobs as "User content". Confirm you accept that label (it does not say the content is readable).
Biometrics: Face ID / fingerprint go through the OS only. Lyfos never receives or stores biometric data, so nothing is declared.

## 6. Google Play Data safety

Data shared with third parties: None for advertising. Service providers acting for us (hosting, email delivery, push delivery) are not "sharing" under Play's definition.
Encrypted in transit: Yes. Account deletion: users can delete the account in the app; also provide a web deletion URL (NEEDS SIGNOR: supply the URL, required by Play).

| Data type | Collected | Shared | Optional | Purpose | Reason |
|---|---|---|---|---|---|
| Personal info: email address | Yes | No | No | Account management, App functionality | Sign-in and service emails |
| Personal info: key holder name/email | Yes | No | Yes | App functionality | Only if the user sets up the Circle of Trust |
| App activity / files and docs: encrypted vault data | Yes (ciphertext) | No | No | App functionality | Sync of encrypted data; we hold no key |
| Device or other IDs: push token | Yes | No | Yes | App functionality | Notifications, can be turned off |
| Financial info: purchase history | Yes | No | No | App functionality | Entitlement for Vault. Card details are never seen by Lyfos; Google handles payment |
| Location, contacts, health, photos/videos library, audio, messages, web history | No | n/a | n/a | n/a | Not collected |
| Crash logs / diagnostics | NEEDS SIGNOR | | | | Same question as iOS |

Add to the Play declaration notes: vault content is end-to-end encrypted on the device and we cannot read it.

## 7. Encryption export compliance

The old draft said `ITSAppUsesNonExemptEncryption = NO`. That answer is probably wrong. The app implements its own encryption of user data (AES-256-GCM, X25519, Argon2id, SHA-256, Shamir secret sharing) beyond what the operating system and HTTPS provide. Apple's questions treat that as encryption that is not exempt.

Draft answer (Ramalingam, 2026-12-19): the app **uses encryption**, and **only standard, published algorithms** (no proprietary or custom ciphers). Algorithms found in the code (apps/mobile/src/lib/crypto.ts and the web equivalents): AES-256-GCM (@noble/ciphers), X25519 + XSalsa20-Poly1305 NaCl box (tweetnacl), Argon2id (@noble/hashes and the native lyfos-kdf module), PBKDF2-SHA256 (iOS native), SHA-256, BIP39 recovery phrases (@scure/bip39) and Shamir secret sharing (secrets.js-grempe); transport is HTTPS/TLS from the OS. The "standard algorithms in addition to the operating system's" option applies. Whether that counts as exempt or needs the annual self-classification report depends on Apple's current questionnaire wording and US/French rules; a human confirms it in App Store Connect when the account exists. Until then `app.json` keeps `ITSAppUsesNonExemptEncryption: false` as a placeholder that must NOT be uploaded as is.

Recommended answers (to be confirmed by a human):
- "Does your app use encryption?" Yes.
- "Exempt?": the standard-algorithms question leads to "No, not exempt" because of the app's own crypto. Expect to set `ITSAppUsesNonExemptEncryption` = true and answer the follow-ups, not false.
- US classification: mass-market encryption item, ECCN 5D992.c, self-classification, with an annual self-classification report to BIS (due each 1 February for the prior year). Apple Connect asks for this; France may need a declaration if the app is distributed there.
- Google Play has no equivalent app-level form, but the developer is still responsible for export rules.

NEEDS SIGNOR: a human (Signor or counsel) must confirm the `ITSAppUsesNonExemptEncryption` value in `app.json` / Info.plist and the ECCN answer before the first TestFlight upload. The builder must not guess. Do not leave it at `false` by default.

## 8. Review notes (App Store and Play, every submission)

```
Lyfos Vault is a zero-knowledge vault for family records plus a personal balance sheet. All vault content is encrypted on the device; the server stores ciphertext only.

DEMO ACCOUNT (reviewers)
Email: <DEMO-ACCOUNT-EMAIL, to be created by Ganura Labs>
Password: <DEMO-ACCOUNT-PASSWORD, to be supplied in the review-notes field only>
Vault passphrase: <DEMO-VAULT-PASSPHRASE>
The demo account is pre-seeded with sample records and already has Vault unlocked.

HOW TO TEST THE PURCHASE
Settings > Upgrade shows Lyfos Vault, a one-time non-consumable in-app purchase (product id in.ganura.lyfos.vault). Use the sandbox account to buy it. Settings > Restore Purchases restores it. It is not a subscription.

WHAT IS FREE
Up to 11 vault entries. The balance sheet, Circle of Trust and Release require Vault.

RELEASE FEATURE
Release is a rule-based hand-over to a nominee chosen by the user, after key holders respond and a waiting period passes. The owner is alerted and can cancel. It does not contact emergency services and gives no medical, legal or financial advice.

ENCRYPTION
The app uses its own standard encryption (AES-256-GCM, X25519, Argon2id, SHA-256, Shamir secret sharing). Export compliance answers are declared in App Store Connect. Biometrics go through Face ID / fingerprint OS APIs only.

DATA / SDKs
No advertising SDKs, no tracking SDKs. No health or location data. Account deletion: Settings > Danger zone.
```

NEEDS SIGNOR: create the demo account and vault and put the real values into the store review fields (never in this file or in git). Credentials are intentionally left as placeholders.
NEEDS SIGNOR: Apple guideline 3.1.1 / 3.1.3: the description says one purchase also works on the web. Confirm this wording is acceptable, or remove "web" from the description if App Review objects. The cheaper web price is not mentioned anywhere in store text, and the app must not link to web checkout on iOS.

## 9. Screenshot plan (6 screens)

Use a seeded demo vault, light mode plus one dark variant if desired. All screens come from the existing app routes. Captions are overlay text (short, calm, no claims beyond the truth).

| # | Caption | App screen shown |
|---|---|---|
| 1 | Everything your family would need. Encrypted on your phone. | Vault tab: records grouped by area |
| 2 | Open it with a glance. | Unlock screen (Face ID) |
| 3 | Scan a document. It is encrypted before it leaves your phone. | Capture screen with a document, then the record detail |
| 4 | Choose the people you trust. | Circle tab: key holders and their status |
| 5 | Release only after a safety hold, and you can stop it. | Release plan / hold-release screen |
| 6 | See your net worth each month. | Wealth tab: balance sheet and chart |

Sizes:
- iPhone 6.9-inch (1320 x 2868): required, primary set (6 screens).
- iPhone 6.5-inch (1284 x 2778 or 1242 x 2688): required fallback set (same 6).
- iPad 13-inch (2064 x 2752): optional. v1 has no tablet layouts (plan lists tablet as out of v1), so NEEDS SIGNOR: confirm `supportsTablet` is false; if false, skip iPad screenshots.
- Google Play phone: 1080 x 1920 minimum, 6 screens captured on a real Android build (or emulator), not the iPhone frames.
- Play feature graphic (1024 x 500) and app icon (512 x 512; iOS 1024 x 1024, no transparency): NEEDS SIGNOR / designer to supply.

Rule: screenshots go through `design-reviewer` before Signor sees them.

## 10. URLs

- Support URL: https://lyfos.in
- Marketing URL: https://lyfos.in
- Privacy Policy: https://app.lyfos.in/legal/privacy.html
- Terms of Service: https://app.lyfos.in/legal/terms.html
- Product Disclaimer: https://app.lyfos.in/legal/product-disclaimer.html
- Security model: https://lyfos.in/security/

NEEDS SIGNOR: Apple wants a real support page; confirm https://lyfos.in has a support contact, or provide a dedicated support URL. Also confirm the privacy policy text matches sections 5 and 6 above (it must state the purchase, push token and encrypted-blob collection).

## 11. Submit checklist

- [ ] Bundle id / package `in.ganura.lyfos` in app.json before first upload (old id was com.signorvale.lyfos; cannot change later)
- [ ] App icon 1024 x 1024 (no transparency); Play adaptive icon; Play feature graphic
- [ ] Screenshots x 6 per device class (section 9)
- [ ] In-app purchase `in.ganura.lyfos.vault` created as a non-consumable in App Store Connect and as a one-time product in Play Console; store prices set there
- [ ] Paid Applications Agreement, bank and tax details done (Signor)
- [ ] Privacy label and Data safety forms filled (sections 5 and 6)
- [ ] Export compliance confirmed by a human (section 7)
- [ ] Review notes with real demo credentials entered in the store forms (section 8)
- [ ] Account deletion URL for Play
- [ ] Character counts re-verified with `python3 -c`
- [ ] TestFlight and Play internal testing done before production release

## 12. Testers

| Role | Name | Email | Notes |
|---|---|---|---|
| Founder | | | |
| Early testers | | | |
