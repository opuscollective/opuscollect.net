# Embedding [untitled] (untitled.stream) in Opus

Researched 2026-12-14. Access dates below are all 2026-12-14.

## Verdict

**Works but undocumented: needs their written OK before we enable it.** Two secondary sources (a Musosoup guide and a Lnk.Bio guide) report that [untitled] has an "Embed Code" option for projects set to Public, so an official embed very likely exists. But we could not reach untitled.stream directly (the sandbox proxy blocks the host with 403, and the page fetcher returned a stored copy of the home page and failed on `/terms` and `/embed/...`). We therefore found no primary documentation, no verified URL or snippet format, and no response headers. The founder's `https://untitled.stream/embed/PROJECT_ID` is unconfirmed by any source. Do not ship until someone copies the real Embed Code from the app, headers are checked from a normal network, and [untitled] confirms in writing.

## Update 2026-12-15: proof of concept on a preview build

Bogo asked for a working embedded player in an isolated preview. What was checked that day, in a real browser on his computer (not the sandbox):

- **Verified:** a third-party site frames the player today. `https://gelatosounds.com/beats/taz-taylor-30-unfinished-beats` carries `<iframe src="https://untitled.stream/embed/Txz2gYoQBUpm" allow="picture-in-picture" allowfullscreen loading="lazy">` (read from the page's own DOM). So the format is `https://untitled.stream/embed/<id>`, the id there 12 letters and digits, with no sandbox and no parameters.
- **Blocked, not refuted:** untitled.stream answers automated browsers with a Cloudflare "Verify you are human" page (HTTP 403), on the embed address opened directly, in both the built-in browser and Chrome driven by Claude. Claude does not complete human checks, so the player, its response headers (`X-Frame-Options`, `frame-ancestors`), `/terms`, and the app's Embed Code dialog were not read. A person's own browser normally passes this check silently; whether a listener ever sees it inside the frame is one of the things to watch.
- **Still unknown:** whether a track has its own embed (the one public example is a project or folder of 30 beats), how a share link's id relates to the embed id, what a private or revoked project shows in the frame, and the Terms.

What the preview build does (branch `claude/project-thread-bqb5w8`, nothing in production):

- `embedTrial` on the [untitled] entry in `src/lib/integrations.ts`; `embedTrialOn(SITE_ENV)` is true on preview and local builds only, so `canEmbed('untitled')` stays false in production and the production link rules are unchanged (`tests/integrations.test.ts`).
- **Add link** accepts a pasted Embed Code or the embed address on a preview. `iframeSrc` takes the first iframe's `src` and throws the rest away; `parseDemoLink` then keeps it only if it is exactly `https://untitled.stream/embed/<id>` (https, that host, no subdomain, port, user name, query or fragment). The stored value is that clean address, never markup.
- **Share links are not converted.** There is no verified rule, so a share link stays "Listen on [untitled]". If [untitled] documents one, add it to `untitledEmbed`.
- The Demo post draws Play; pressing it stops Opus's own player and makes the frame (nothing is requested from [untitled] before the press). The frame is their player, whole: `sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"`, `allow="autoplay; encrypted-media; picture-in-picture"`, 352px high. "Listen on [untitled]" stays beside it. The post's own address and Share stay on Opus; Opus never fetches, proxies or stores their audio, and who may hear it is decided by [untitled] inside the frame.
- `/lab/untitled-embed`: a test page, open without an account on preview builds only (`labOpen` in `src/lib/private-access.ts`; 404 in production). Paste a code, pick a height, switch the sandbox off to compare, and watch what their player does on a desktop and a phone.

Before this could go to production: Bogo's own test of a track and a project (public, then switched to Invite Only), a read of their Terms, and their written OK (the draft email below).

## Findings (2026-12-14)

| # | Question | Finding | Status | Source (accessed 2026-12-14) |
|---|---|---|---|---|
| 1 | Documented embed feature, snippet formats | Share, then Invite Only, then switch to Public "enables the Embed Code option"; Embed button opens a player preview with a code button to copy the full code. Snippet text not shown anywhere. oEmbed: not found. Single track vs whole project: not found (Lnk.Bio says "for the track"; Musosoup describes a project/release). | Reported by a secondary source (existence); Not found (snippet, oEmbed) | https://musosoup.com/blog/how-to-upload-a-single-ep-or-album-on-untitledstream-for-musosoup ; https://lnk.bio/linkin/embed-untitledstream-on-your-lnkbio-page |
| 2 | Share URL formats; embed id relation | `/library/project/<id>`, `/library/track/<id>`, short links: not found in any source we could read. `/embed/PROJECT_ID`: Not found; direct fetch returned client_error. | Not found | https://untitled.stream/embed/PROJECT_ID (fetch failed) |
| 3 | iframe playback on mobile/desktop, iOS, autoplay | Nothing published. | Not found | none |
| 4 | Auth, privacy, revoke, expiry | Access modes seen: Invite Only and Public (embed only when Public). Store listing: "manage who has access to projects". Listener login, passwords, link-only mode, behaviour on revoke/delete, expiry: not found. Privacy policy says content may be public if you choose and can be copied by others. | Reported by a secondary source (Invite Only / Public); Verified from a primary source (privacy statement); rest Not found | https://musosoup.com/blog/how-to-upload-a-single-ep-or-album-on-untitledstream-for-musosoup ; https://untitled.stream/privacy (stored copy); https://play.google.com/store/apps/details?id=stream.untitled |
| 5 | Customisation (size, theme, params) | Not found. Lnk.Bio and Musosoup mention a preview only. | Not found | as row 1 |
| 6 | Host page needs (iframe attrs, `allow`, CSP) | Unknown. No headers could be fetched (X-Frame-Options, CSP frame-ancestors): fetching blocked by proxy / client_error. | Not found (headers not retrieved) | https://untitled.stream/embed/PROJECT_ID |
| 7 | API, OAuth, partner programme, contact | No API or developer page found; home page (stored copy) mentions none. Support email listed on Google Play: contact@untitled.stream. Developer: "sin titulo, inc". | Verified from a primary source (contact, no API on home page); API absence otherwise Not found | https://untitled.stream/ ; https://play.google.com/store/apps/details?id=stream.untitled ; https://apps.apple.com/us/app/untitled/id6445854828?platform=mac |
| 8 | Terms on embedding, framing, automated access | Terms page at https://untitled.stream/terms (linked from App Store) could not be read (client_error). Privacy policy: "our content may be integrated into web pages or other online services that are not associated with us." | Terms: Not found (unread). Privacy: Verified from a primary source (stored copy) | https://untitled.stream/privacy |
| 9 | Comparison | See below. | | |

### Comparison (context only)
- SoundCloud: the HTML5 Widget is officially documented with an iframe on `https://w.soundcloud.com/player/?url=...` and `allow="autoplay"` (https://developers.soundcloud.com/docs/api/html5-widget, verified). oEmbed was not on that page; we did not verify it elsewhere.
- Dropbox / Google Drive audio links: not researched in this pass; treat as Not found. Do not assume they embed.

## Technical recipe

Not supported by evidence yet, so nothing should be enabled. When [untitled] confirms, the parsing must be built from the **real** code copied out of the app, not guessed. Provisional shape only (marked unverified):

- Accept only the exact host: `^https://untitled\.stream/embed/([A-Za-z0-9_-]{6,64})(?:\?[A-Za-z0-9=&_%.-]*)?$` (id charset and length are guesses; replace with the real ones).
- Store only the parsed id; rebuild the URL on the server. Never accept raw iframe HTML from members.
- Markup (provisional): `<iframe src="https://untitled.stream/embed/ID" title="Unfinished music from [untitled]" loading="lazy" allow="autoplay" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin" width="100%" height="..."></iframe>`. Drop `autoplay` unless they say it is needed; test whether `sandbox` breaks playback.
- CSP: add `frame-src https://untitled.stream` to the page CSP (and only on Demo pages). Add `https://*.untitled.stream` only if the player loads from a subdomain.
- Do not hide or crop their branding or controls; keep their player visible at the size they give.
- Failure states to design: framing refused (X-Frame-Options / frame-ancestors), embed id 404 or deleted, project switched back to Invite Only or revoked, player loads but needs sign-in, network or CSP block, slow load. Each shows a plain line and a link "Open on [untitled]" instead of a blank box.
- Rule inside Opus: an embedded [untitled] project is never treated as Opus-private audio; label it as hosted on [untitled] and tell the owner it is public there.

## To test on a real phone (iPhone Safari and Android Chrome)
- Player renders and sizes correctly inside our page, light and dark.
- Tap to play works; audio continues when the screen locks or the app is backgrounded (or document that it does not).
- Only one audio source plays at a time next to our own Demo player (we cannot pause theirs from outside).
- Playing a second embed; scrolling past while playing; orientation change.
- Behaviour when the owner flips the project to Invite Only or deletes it.
- Whether a listener without an [untitled] account can play.

## Draft message to [untitled] (founder to send; nothing has been sent)

> To: contact@untitled.stream
> Subject: Embedding your player on Opus (opuscollect.net)
>
> Hi, I'm Bogo, founder of Opus Collective (opuscollect.net), a collaboration platform for music creators. Our members often keep unfinished music on [untitled]. We would like to let a member paste their own public [untitled] Embed Code so people can listen to it inside their Opus profile, with your player, branding and controls fully visible. We do not download, proxy or rehost any audio.
>
> Could you confirm in writing: (1) that the Embed Code option is an officially supported feature and the exact URL format for a single track and a whole project; (2) that third-party sites may frame it; (3) any limits, parameters (size, theme) and known iOS or autoplay issues; (4) what listeners see if the owner makes the project private or deletes it; (5) whether you have an API or partner contact we should use instead; (6) anything in your Terms we should follow.
>
> Thank you,
> Bogo

## Open items
Read https://untitled.stream/terms from an unrestricted network; copy a real Embed Code from a Public test project; record `curl -I` headers for it; get the reply above in writing.

## Update 2026-12-15 (evening): verified blocker, and SoundCloud instead

- Bogo's test in his own desktop Chrome: `https://untitled.stream/embed/Txz2gYoQBUpm` shows a player in its own tab and plays on gelatosounds.com, and shows Chrome's broken-frame icon on the Opus preview with the sandbox on and off. Opus sends no header that blocks frames. Conclusion: [untitled] allows only approved sites to frame its player. Their response headers could not be read by Claude (human check). Bogo's decision: drop the [untitled] embed; it stays a link. Only their written OK reopens it (email draft above).
- SoundCloud: Opus's own player drives SoundCloud's widget out of sight (details in CLAUDE.md). Sources read 2026-12-15: Widget API (developers.soundcloud.com/docs/api/html5-widget), attribution (…/docs/api/buttons-logos: credit the uploader, SoundCloud's logo, link to the track), API terms (…/docs/api/terms-of-use: section 5 no storing, section 8 attribution, section 3 no playback experience combining SoundCloud content with other services unless licensed, section 6 no ads around content). Open before production: section 3, the official logo, a real iPhone test.
- Share sheet: Web Share Target works for an installed web app on Android (Chrome); Safari on iPhone does not support it (WebKit bug 194593), so Opus appears in the iPhone share sheet only as a native app. Not built.
