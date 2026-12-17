# Signature creative profile: three directions (2026-12-15)

Concept pages only. Nothing in this folder is imported, built or deployed by the app (it sits outside `src/` and `public/`).
Bogo's brief: three high-fidelity profile directions on his own profile and the Scenic artwork, before any implementation.

- `a.html` A, Editorial: photography-led, the profile as a magazine opener.
- `b.html` B, Atmospheric: light taken from the featured artwork, the Featured work as a playing surface.
- `c.html` C, Signature Opus: black and white, the Line, silver on the play control, the creative network.

Serve the folder over http (`python3 -m http.server`) and open a page. The bar at the top switches theme, visitor / owner,
Bogo / a limited profile, "With examples" / "As it is today", offline / in a Session, and (owner) the Customize sheet.
The same switches are address parameters: `t=dark|light`, `v=visitor|owner`, `who=bogo|limited`, `d=full|real`, `live=1`,
`tab=overview|music|demos|credits|about`, `sheet=customize`, `bar=0` (hide the switcher for screenshots).

## What is real and what is not
`data.js` says it line by line. Real, read from his live profile on 2026-12-15 with his OK (read-only): name, role, city,
bio ("still becoming."), Verified, Founder, his three links, six specialties, three releases (Scenic, Amazing, Ascend) with
dates, his roles and Scenic's tracklist, and his one highlight (Morning Aux, a YouTube live). His profile today has no Demos,
connections, credits on other people's releases, groups, genres, photos gallery or availability, so "With examples" adds
invented ones, each tagged **Example** on screen. The limited profile (Tessa Lane) is invented entirely and labelled.
Ascend's cover lives in production storage and Morning Aux's thumbnail on YouTube; neither is in the concept, so both
show the quiet stand-in the app would never need.

## Rules every direction follows
Shared files: `base.css` (tokens mirroring the app, the member shell, the one button, badges, the Customize sheet),
`shared.js` (`OP`: state, data `OP.P`, `OP.owner`, icons, badges, `wave`, `pic`, `tabs`, `mount`), `data.js`.
A direction is `x.html` + `x.css` + `x.js`; `x.js` builds one HTML string from `OP.P` and calls `OP.mount(html, name)`.

1. **Identity stays together**: round avatar, name, Verified seal, Founder mark, primary role, city, short bio and the
   external links read as one group. Detailed specialties are in About, not the header. The header is compact: at most
   about 380px tall at 1440 and no full-bleed cover image.
2. **Actions.** Visitor: Request session (only when the member publishes availability), Connect, Message, Share, "···".
   Owner: Edit profile, Customize, Share, "···". The owner's page is otherwise the visitor's page.
3. **Tabs**: Overview, Music, Demos, Credits, About, from `OP.tabs()`, one shareable address (`/bogo`, `/bogo/music` …).
   A visitor never sees an empty tab or section; a profile with fewer than three tabs is one page with no tab bar.
   The owner sees all five; an empty one opens on one quiet prompt for that section.
4. **Overview never repeats**: Featured is the member's pick (a release, a Demo, a video, a collaboration or a highlight);
   the music shelf under it leaves the featured work out. Music has the complete catalogue.
5. **Credits** are contributor-first like the release pages (PR 69): one row per release with all of the person's roles,
   own releases and other people's separated, standing (Confirmed / Self-reported) shown quietly. Someone with credits and
   no releases (the limited profile) leads with Credits and looks complete.
6. **Highlights are pictures**: thumbnail or artwork, a kind (Video, Photo, Release), a title, one line of real metadata.
7. **Three marks that never collide**: Verified = the blue seal by the name. Founder = gold lettering with the OC mark
   (and at most a hairline gold ring). Live = red (`--now`), only while in an eligible public Session, drawn differently
   from both (each direction shows how).
8. **Owner prompts**: one quiet row in the place the section would stand, never a checklist at the top. At most three on Overview.
9. **Opus standard**: system font (Space Grotesk only in the wordmark and the Founder mark), nothing under 13px except
   tab-bar labels, sentence-case headings, no caps kickers, no hairline box around a block (groups sit on `--fill`,
   16px corners, never a card in a card), people are circles and works are rectangles, never initials, 44px targets on
   phones, no `backdrop-filter`, no horizontal overflow, colour only from artwork, photographs and the three marks.
   No follower counts, plays, scores or rankings.
10. Dark is the default and light is designed with equal care. Check 1440, 1280, 768, 390 and 320.

`index.html` lists the three. Boards (one per direction): `/mnt/project-files/profile-signature-2026-12-15/`.
