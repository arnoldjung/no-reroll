# NoReroll

A client-side name picker for giveaways and shared decisions. Paste a link to a post, listing or page and 2–100 names, one per line. Review any merged entries, pick a recipient, then share the result link. Select **Who’s next?** to reveal second through fourth place without drawing again.

The live counter measures the full result URL after normalization and encoding. New draws show a warning at 1,800 characters and allow up to 2,000 characters to make sharing easier. Existing longer receipts still open.

## Cleaning up pasted lists

Choose **Clean up list** to review copied text. The kept and filtered lists update as you type. The default phrases are Reply, Like, Share, Edited and Interested. Filtered terms appear once with a count. Open a term to see the original lines. Add your own phrases separated by commas or new lines. Filters match whole words and phrases anywhere in a line by default. Uncheck that option to match entire lines only. Use **Add back** for a filtered name or **Edit** to give a duplicate a distinct nickname. Manual changes survive filter edits but reset when you change the original text. **Use list** replaces the names in the picker. Cancel leaves them untouched.

## Checking a draw

Choose **Check this draw again** on the receipt to fill in the original details, or select **Check a past draw** on the picker and enter them yourself. Use the time shown on the receipt in your own time zone. A time like 2:03 uses the 2:00 window. The earliest available full window is August 23, 2023 at 15:10 UTC. New draws still use the current time by default.

Compare the receipt’s source, five-minute window and full list with what the group agreed on. Anyone can open the link and recompute the scores. Agree on eligibility and spelling before running the draw. The current round is public. Anyone can preview results, change inputs, select another window or change their clock. The signature authenticates the public round only. There is no proof of when the list was finalized or how many draws were attempted.

Anyone with the result link can see the names and normalized post address, including the group name or number for new Facebook group receipts. Older Facebook receipts display and replay using the saved post number alone. Avoid links with private tokens or confidential query values. Use distinct nicknames if privacy matters. The browser requests a signed round from drand. Names and source are never sent to drand. Links may remain in browser history.

## Algorithm v2

1. Use the numeric post ID for Facebook group permalinks and the canonical listing URL for Facebook Marketplace items. Open shortened Facebook share links first. For other web links, normalize the scheme to HTTPS, drop fragments and trailing slashes, remove common tracking parameters (utm_*, fbclid, gclid, msclkid), and sort remaining query keys. Choose a direct link that identifies the page without a fragment.
2. Apply Unicode NFKC, remove default-ignorable characters, collapse whitespace and compose accents. Strip punctuation, spaces and modifier apostrophes for the scoring key, lowercase it and apply NFC. Keep the first display spelling for each key. Review collisions such as “Ann Marie” and “Annmarie”. Accents, similar-looking letters in different alphabets and alternative spellings can still produce different scores.
3. Floor the device clock to a five-minute boundary in Unix milliseconds. Use quicknet round 1 + (start - 1692803367000) / 3000. Verify the BLS signature over the SHA-256 digest of the big-endian 64-bit round using the pinned public key. Retry that same round if unavailable. The seed is SHA-256 of the signature bytes.
4. Hash the UTF-8 JSON array [2, sourceId, sortedNameKeys, start, seed] using SHA-256. Each score is SHA-256 of the UTF-8 JSON array [drawHash, nameKey]. Use compact JSON, lowercase hexadecimal digests and ascending score order. Lowest wins.
5. Share the unpadded base64url encoding of UTF-8 JSON [2, sourceId, names, start]. For Facebook group posts, append a period and the group identifier to the fragment to display the permalink. This suffix is separate from the scoring inputs. Opening a receipt reuses its original round. Older v1 links still use independent scores without public randomness and are labeled as legacy.

## Optional visitor statistics

Set the public GoatCounter site code in the `goatcounter-site` meta tag in index.html. Leave it empty to disable analytics. Enable [visitor counts](https://www.goatcounter.com/help/visitor-counter) in GoatCounter settings for the **Site stats** dialog and per-receipt visitor counts. This allows public counter lookups for known paths. The dashboard can stay private. Counts may lag by four hours.

Only the production GitHub Pages origin sends counts. The picker and receipt use fixed paths. Opening a receipt records two additional events, one for the hashed source and one for the hashed ranking. This keeps separate draws on the same post distinct. Draw completions, replays and successful link copies have separate events. The public table shows visitors by activity for the last 30 calendar days (UTC) and all time. Repeated actions by the same visitor may count once.

Analytics requests omit the receipt link, participant list, referrer and raw source. Someone who knows a post address can compute its hash. With Do Not Track or Global Privacy Control enabled, the app sends only a generic `/picker` or `/receipt` page view and skips all events and per-receipt lookups.

GoatCounter still receives normal network metadata. Its [Sessions setting](https://www.goatcounter.com/help/sessions) applies to the whole site. Turn it off under Settings → Data collection to count page views without grouping visitors by IP address and browser. With sessions off, repeat views count separately.

## Development

Run `npm start` with Node 20+ and open [the preview](http://127.0.0.1:4174). The browser bundle is checked in. After editing main.mjs or beacon.mjs, run npm ci and npm run build to regenerate app.mjs. The bundled noble libraries are covered by THIRD-PARTY.txt. GitHub Pages can serve the repository root over HTTPS.

Run `npm test` for the algorithm tests. For browser tests run `npm ci`, `npx playwright install chromium --only-shell` and `npm run test:browser`.

Created by [arnoldjung](https://github.com/arnoldjung/no-reroll). Licensed under [Apache 2.0](LICENSE).
