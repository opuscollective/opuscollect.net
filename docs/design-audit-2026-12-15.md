# Design-system audit, 2026-12-15

**This is a code audit, not a visual review.** It comes from reading pages, components and stylesheets and from grep counts. Nothing was rendered, no screenshot was taken, and no file under `src/` was changed. A grade below says how far the code is from the system, not how a screen looks. Counts are rough (grep, not a parser). The reference is Settings (`SettingsShell.astro`, `SettingsPanes.astro`, `settings.css`) and the written rules in CLAUDE.md. Older debt in `docs/refinement-audit.md` is not repeated unless it is still true and worth a number.

## 1. Summary

| Area | Grade | Top three issues |
|---|---|---|
| Home | Minor drift | `home.css` has 12 literal hex values; `.hj-seg` is a local segmented control (36px, home.css:63) next to the new `.seg`; "From Opus" links to `/events` (world.astro:203). |
| Discover | Aligned | `.dv-chip` is a 36px local chip (discover.css:214); 4 hex values; one explanatory paragraph in the interests sheet (discover.astro:315). |
| World | Structural | `world.css` is 132 KB, 46 distinct font sizes, 17 `!important`, 54 sub-13px sizes; local switch `.wp__switch` and local segmented `.wp__kinds`; `.cdlg` dialog is not a sheet. |
| Profiles | Minor drift | Profile page is mostly tokenised, but 1258 lines in one file, a non-sheet connect dialog (`.cdlg`), and the editors `/account/profile` and `/account/page` still on `.app__wrap` with local pickers. |
| Demos | Aligned | Best token use of the feature sheets (223 `var(--`, no hairline boxes, no caps); DemoPost has a hand-built tablist (`.dmv`) and 16 `data-busy` which is the model; a few 28px targets (demos.css:82,85). |
| Sessions | Needs a pass | `sessions/new.astro` has three hand-made radiogroup chip rows and no `data-busy`; `sessions.css` has 22px and 28px face dots and 24 font-size lines; `LivePop` uses `.hap__tabs`, which has no CSS left. |
| Works and releases | Needs a pass | `works/[id].astro` has 20 inline `style=` and 5 `select.select`; `works.css` has 19 distinct font sizes and 10 sub-13px; works/add.astro has no `data-busy`. |
| Services | Minor drift | Close to the system (73 tokens, 6 font sizes); `projects/[id].astro` has 16 inline styles; `.sv-check` uses a raw 20px checkbox, `.sv-state` is 24px. |
| Studios and Business | Structural | `business.css` (34 KB) redefines `.sw` and `.chip`, has 19 font sizes, 23 hex values and 12 hairline boxes; `business/index.astro` has 10 inline styles and its own `<h1>` and tab row (`.biz__tabs`). |
| Groups (clans) | Needs a pass | `clans.css` has 7 hairline boxes; four clan pages still on `.app__wrap`; 5 and 6 inline styles on `clans/mine` and `join/[token]`. |
| Network | Minor drift | Uses `.pg`, `.state`, sheets; a 40-word `pg-sub` (network.astro:78); `icon-btn nwc__more` is a local menu trigger. |
| Messages | Needs a pass | `Messages.astro` has 13 literal radii, 18 literal heights, 15 literal font sizes or inline styles, its own `.om__tabs` and `.om-menu`; not `.tabs` or `.menu`. |
| Notifications | Aligned | One list, one `notify()`; wording in `notice.ts`. Not audited for copy length beyond Home rows. |
| Search | Minor drift | Discover search is on the system; World's search and filters are in `world.css` with 30 `focus-visible` rules but a local switch and local chips. |
| Administrative | Needs a pass | `access.astro` and `moderation.astro` have 0 `.skel`, 0 `data-busy`, 0 toasts on moderation; two long lead paragraphs; `ea__*` classes are local. |
| Onboarding | Minor drift | Sign-in family is approved and left alone. `start.astro` and `sign-up.astro` have 2 and 5 inline styles; `start.astro` role picker is a local `.chips` radiogroup; no `data-busy`. |
| Menus, overlays, sheets | Minor drift | 22 `dialog.sheet`, no `alert(` or `confirm(` calls. Exceptions: `.cdlg` (2 dialogs), `.lbx` lightbox, `.rpt` is fine. Five hand-built menus (theme, account, Messages, Demo "···", `ca__menu`). |

## 2. Findings by area

### Home
- `src/styles/home.css`: 12 hex values, 64 token uses. The hex values should be tokens.
- `home.css:63` `.hj-seg button` is a 36px pill segmented control. `.seg` now exists in `system.css`. Same job, two components.
- `world.astro:203` "From Opus" has a link "All" to `/events`. See section 4.
- `world.astro:172,191` section links "All" and "Discover" are bare `a` elements in `.sec-head`; fine, but "All" three times in one page says nothing about where it goes.
- `world.astro` has 0 `.skel`: the page is server rendered, so this is acceptable. The tablist `hj-strip` (line 93) is a local tab row rather than `.tabs`.
- Instructional copy: none long. Good.

### Discover
- Best aligned page of the data-heavy screens. `discover.css` 22 KB, 10 font sizes, 129 token uses, 0 hairline boxes, 0 caps.
- `discover.css:214` `.dv-chip` is 36px; on phones it is under the 44px rule unless a media rule lifts it (not found).
- `discover.astro:315` "From what you pick here, your specialty, city, genres and connections. Private Demos, messages and files are never used, and taps are not tracked." This is the explanation of ordering. It sits in a sheet, which is the right place. Shorten (see copy list).
- 4 hex values in `discover.css`.

### World
- `src/styles/world.css`: 132,058 bytes, 1601 lines, 46 distinct `font-size` declarations, 17 `!important`, 63 `@media`, 50 `:hover` against 1 `@media (hover: hover)`, 36 hex colours, 54 font sizes under 13px (12px x28, 12.5px x9, 11px x8, 10px x4), literal radii (8px x10, 999px x9, 10px x8, 4px x7, 12px x6, 14px x5) against 31 `var(--r-`.
- The sheet is layered by date, not by component. Section comments name Bogo dates ("Softer cards 2026-11-29", "City shelves 2026-11-30", "The hello 2026-12-03", "City card Opus score 2026-12-02") and later blocks override earlier ones. Dead or near-dead: Opus score selectors are gone from markup (`wg__score`, `wg__bar` have 0 uses), `.wp__foot` (10 rules, hidden by decision), `.wh__go` (hidden), `.wp__quick` (hidden). Probably 300 to 500 lines can go.
- `WorldApp.astro:183-185` three `label.wp__switch` hand-rolled switches (10 rules in `world.css`). Replace with `.sw`.
- `WorldApp.astro:133` `.wp__kinds` is a local segmented control with a sliding thumb (`world.css:130-138`). It is a deliberate animated pill; either `.seg` gains the sliding thumb or this stays as the one exception.
- `world/ViewSwitcher.astro:12` `.vs` is a second local segmented control (Split / List).
- `world.css:615,622,689,698,702` literal `rgba(...)`, `#f4f4f4`, `#000`, `#0d0d0f` on follow buttons, the city card and the entering overlay. Some are legitimate (text over a photograph); the follow button and `.wx__opt` should be tokens.
- `WorldApp.astro:274` and `[handle].astro:409` `dialog.cdlg` (connect with a note) is not `dialog.sheet`. `connect.css:2` uses an 18px radius and a literal shadow, a `backdrop-filter` blur and its own animation. Not a bottom sheet on phones. Two call sites.
- `LivePop.astro:24` and `HappeningPop.astro:29` use `.hap__tabs`, which has 0 rules in `src/styles` (it is styled inline in the component). HappeningPop is not drawn (`HAPPENING_ENABLED` false).
- Loading and empty states are good: `previewSkeleton`, `.skel` in `world-page.ts`, `showEmpty` (world-page.ts:639).
- `world-page.ts:737` city card carries "What's Happening" with "All events" to `/future?tab=our`, and `:1886` "All parties" to `/party`. Both are in the member's main screen. Hidden until rows exist, but they are entry points to deferred pages.

### Profiles
- `[handle].astro`: 1258 lines, one style block, mostly tokens (6 hex, 1 sub-13px, 1 inline radius). Good for its size. `Journey.astro` (dormant) still carries 7 sub-13px sizes and 4 literal radii and is imported only if `progress` returns; delete or leave dormant.
- `[handle].astro:687` `dialog.lbx` lightbox is a deliberate full-screen viewer. Accept as an exception and document it.
- `[handle].astro:409` `dialog.cdlg`, same as World.
- `/account/profile` and `/account/page` are on `.app__wrap` rather than `.pg` (profile.astro, page.astro). `page.astro` has 6 literal radii and 8 literal heights, and hand-built radiogroups for accent and backdrop (`pg__sw`, `pg__bd`, lines 86, 92). The profile editor (`pe-pick`, profile.astro:69) is a local single-choice grid. Three pickers, three implementations.
- `/account/page.astro` and `ProfileEditor.astro` (`?edit=1`) overlap: both edit sections and links. This is the "merging duplicated editors" decision in section 5.
- `/account/photos` and `/account/availability`: `.app__wrap` (photos), `.pg` (availability). availability.astro uses `.sw` three times and `.rows role=radiogroup` (line 57), which is the right pattern. It has 1 `<select>` for time zone, acceptable.
- No `data-busy` in `account/profile.astro` or `page.astro`; saves use toasts (2 and 5 `opusToast`).

### Demos
- Closest to the standard. `demos.css` 34 KB, 8 font sizes, 223 token uses, 0 hairline boxes, 0 caps, 1 `!important`.
- `DemoPost.astro:138` `.dmv` version tablist is a local tab row (not `.tabs`). `DemoPost.astro:113` uses `.menu dmp__menu`, correct.
- `DemoPost.astro` 2 selects, 6 checkboxes (check that they are `.sw`); 16 `data-busy` is the model for other pages.
- `demos.css:82,85` 28px targets (`.dmr__wait`, `.dmr__go`), `demos.css:61` 40px play. Under 44px on phones unless padded by an invisible hit area; not verified.
- `[handle]/demos/[slug].astro` and `demos/[id].astro` have 0 `.skel`, 0 `.state`: they redirect or 404, acceptable.
- `dmp__hint` (DemoPost.astro:440): "Listeners can record what they hear, and a download can't be taken back. Going Private or removing someone stops access at once." It is a privacy line at the point of decision, which the rules allow. Shorten only.

### Sessions
- `sessions.css` 8 KB, 24 `font-size` lines, 0 hairline boxes. Face dots are 22px (sx__faces) and 28px (sact__ppl); they are not buttons, so acceptable.
- `sessions/new.astro:135,150,174` three hand-made `role=radiogroup` chip rows (`osn__chips`, `osn__pick`), and `:29`-ish `.pg` is not used (`.app__wrap`). No `data-busy` on Start session, the most important button in the app, although `sessions/[id].astro` has 3. 3 inline styles.
- `sessions/connect.astro`: 0 `.skel`, 0 `.state`, 0 `data-busy`.
- `LivePop.astro` (Sessions panel) has `.sact`, `.skel`, `data-busy` (3). `SessionDock.astro` has 3 `data-busy` and 7 literal heights.
- `sessions/requests.astro` uses sheets and `.state`. Good.
- `sessions.css` `.wses__steps` (counter list, sessions.css:57) is for the old five-step flow, probably dead.

### Works and release pages
- `works.css` 17 KB, 19 distinct font sizes, 10 under 13px, 1 `!important`, 1 hairline box, 3 caps. `.wk-ex` is 20px tall and `.wk-show__tag` 24px: tags, not controls, but both are below the 13px type rule in places.
- `works/[id].astro` is the worst page in this group: 20 inline `style=` (lines 47, 54, 63, 64, 67 and more), 5 `select.select` including two role pickers that could be a menu, 3 raw checkboxes. This is the work editor.
- `works/add.astro` and `AddWork.astro` use `.state`, `.skel`; `works/add.astro:44` `.tabs aw__src` is correct use of `.tabs`. No `data-busy`.
- `works/mine.astro` has `.state` and the "..." menu through the shared pieces.
- `r/[id].astro` has `.state`, 2 `data-busy`, 1 sub-13px. Good.
- `works/index.astro:54` marketing page for visitors; copy is long ("Credit the producer, the writers...").
- `WorksProfile.astro` has 8 hex values and 3 literal radii. It is a legacy profile component; check it is still imported.

### Services
- `services.css` 9.5 KB, 6 font sizes, 73 token uses, 0 hairline boxes. Aligned in style.
- `projects/[id].astro` 16 inline `style=` (for example line 148, `margin-top:var(--s-4)`). `projects/[id].astro:96` and `services/[id].astro:51` repeat the payment disclaimer in three different long forms.
- Payment copy appears in `services/[id].astro:51`, `services/mine.astro:70`, `business/services.astro:19`, `projects/[id].astro:96,148`: five places, five wordings of one rule. One shared line component fixes it.
- `services/new.astro` 2 selects, `opportunities/new.astro` 1 select, 0 `.state`, 0 `data-busy`.
- `.sv-check input` 20px raw checkbox (services.css:59) should be `.sw` or the shared check.

### Studios and Business
- `business.css` 34 KB: 19 distinct font sizes, 23 hex values (`#2a2a2a`, `#3fae6a`, `#d1604d`, fallbacks inside `var(...)`), 3 `!important`, 12 `border: 1px solid` boxes, 3 caps.
- `business.css:327-330` redefines `.sw` (50x30, a different size from `system.css`). `business.css:272-275` redefines `.chip` (36px, 999px). This is why Business switches and chips look different from Settings.
- `business/index.astro` has its own `<h1>` ("Your studio. More sessions.", line 53), 10 inline styles, a `.biz__tabs` row (business.css:33), and a hero (`bizhero.css`). Marketing and dashboard share one URL.
- `business/studio.astro:29` uses `.tabs st-steps` (correct base) but 1 select, 4 inline styles, 0 `data-busy`.
- `business/hours.astro` uses `.sw` once and 2 raw checkboxes.
- `bookings/[id].astro` 12 inline styles; `bookings/index.astro` and `account/bookings.astro` are two lists of the same thing (`/account/bookings` has `.state`, `/bookings` does not).
- `studios/index.astro` has `.state`; `studios/[handle].astro` has `.skel` but 9 inline styles.
- `business/index.astro:71` notice: "Studio tools are in early access while we pilot in Birmingham. Bookings are requests you accept or decline. Home studio addresses stay private." Three sentences in a banner.

### Groups (clans)
- `clans.css` 15 KB, 11 font sizes, 7 hairline boxes. `clans/mine`, `clans/new`, `clans/invite/[token]`, `clans/join/[token]` are on `.app__wrap`. `clans/join/[token]` has 6 inline styles, `clans/mine` 5, `clans/new` 3.
- `c/[handle].astro` has 10 inline styles; `style={'order:...'}` is legitimate (section order), the rest are not. 1 select, 1 raw checkbox, 0 `.skel` or `.state`.
- `clans/invite/[token].astro:25` its own `<h1 class="iv__title">`.

### Network
- On `.pg`, `.state`, sheets (nw-remove). `network.astro:78` long `pg-sub`. `network.astro:157` `icon-btn nwc__more` is a local menu. 1 `data-busy`. 1 select.

### Messages
- `src/components/messages/Messages.astro` 360 lines, 13 literal radii, 18 literal heights, 4 sub-13px, 4 hex. Own tab row `.om__tabs` (line 22) and menu `.om-menu` (line 112). `scripts/messages.ts:96` uses the quiet mark, no initials (the old debt is fixed). Skeletons are present (`messages.ts`, `group-chat.ts`).
- Messages is the most used screen after Home and the furthest in code from the system. It needs its own pass, not a sweep.

### Notifications
- Home "For you" rows are `.hj-row` with `btn-app--sm`. Wording is centralised in `src/lib/notice.ts`. One source, which is the right shape. Not graded lower. Action buttons switch between ghost and filled on a rule (`NEEDS_ANSWER`, world.astro:164), which is good.

### Search
- Discover search is on the system. World search lives in `world.css` and `WorldApp.astro` (4 selects at the filter sheet, 3 local switches, `.wp__chip`, `.wp__filterbtn`).
- Two different search affordances (Discover, World) share no component. Acceptable while their scopes differ.

### Administrative
- `access.astro` and `moderation.astro` use `.pg`, `.notice`, `.state` but have 0 `.skel`, 0 toast calls on moderation, 0 `data-busy` on the Keep / Hide buttons, and `ea__*` local classes for the dashboard. The dashboard (`ea__chart`, `ea__facts`) is the only chart-like surface; no chart component exists.
- `moderation.astro:25,31,49` three lead paragraphs of 20 to 35 words. `access.astro:69,73,189` the same.
- `SettingsPanes.astro:260` `.rows-note`: "Keys are saved in Cloudflare under the Worker's Variables and secrets, as Secret. Production and previews keep separate sets." Admin-only, fine.

### Onboarding
- Sign-in family: not touched (approved). Out of audit: `signin.css` 11 font sizes, 8 hex values, which is the approved glass material.
- `start.astro:93` role picker is `.chips role=radiogroup` (local). 2 inline styles, 0 `data-busy`, 1 toast.
- `sign-up.astro` 5 inline styles, 1 raw checkbox (the consent row, `ConsentRow.astro`, is shared; check the page uses it everywhere).
- `join.astro`, `home.astro`, `me.astro`, `directory.astro`, `releases.astro`, `music.astro`, `musicians.astro`, `organizations.astro`: legacy or redirect pages with 0 `.state`, 0 `.skel`. Confirm they redirect; if so, delete.

### Menus, overlays, modals, sheets
- `dialog.sheet`: 22 uses across settings, sessions, services, connected, Demo, Discover, report, confirm. No `alert(` or `confirm(` calls remain in `src` (the matches are `ConfirmCode.astro` function names). `confirm-sheet.ts` is the replacement.
- Not sheets: `dialog.cdlg` (2, `connect.css`), `dialog.lbx` (1, profile lightbox). `connect.css` is 2.7 KB for one dialog.
- Hand-built menus: theme (`ThemeSwitch.astro:30`, `.theme__menu`), account (`SiteHeader.astro:97`, `.acct__menu`, visitors), Messages (`Messages.astro:112`, `.om-menu`), Demo "···" (`.menu dmp__menu`, correct), connected accounts (`connected.astro:122,138`, `.rows ca__menu`, correct). `ThemeSwitch.astro:52,60` is a local segmented control (`.theme--seg`) next to `.seg` in Settings Appearance.
- Custom popovers: `guide.ts` hints (by design), `Assistant.astro`, World map popups.

## 3. One-off values (counts)

Literal sub-13px font sizes in CSS and component styles (excluding the 11px tab-bar labels), by file: `world.css` 54, `global.css` 16, `party.css` 15, `works.css` 10, `feedback.css` 9, `Journey.astro` 7, `SiteHeader.astro` 7, `HappeningPop.astro` 7, `product.css` 5, `future.astro` 4, `Messages.astro` 4, `system.css` 3, `music.css` 3.

Distinct `font-size` declarations per sheet: `world` 46, `works` 19, `business` 19, `system` 18, `global` 17, `party` 17, `feedback` 16, `product` 11, `signin` 11, `clans` 11, `discover` 10, `sessions` 9, `events` 9, `settings` 8, `demos` 8, `music` 8, `bizhero` 8, `app` 7, `home` 7, `services` 6, `connect` 6, `portraits` 4. The target is the `--fs-*` scale of about 8. `system.css` itself at 18 is higher than it should be for the file that defines the scale.

Hex values outside `tokens.css` (sheets): `world` 36, `business` 23, `party` 14, `home` 12, `global` 9, `signin` 8, `bizhero` 6, `profile` 6, `product` 26 (mostly `--px-*` variable definitions), `discover` 4. In components: `ProductTiles` 23 (marketing), `Hero` 9, `WorksProfile` 8, `SiteHeader` 6, `[handle].astro` 6.

`font-weight: 300`: none in any sheet. Three in `Hero.astro` and one in `[handle]/links.astro:`. The links page is not the hero; change it.

`!important`: `world` 17, `global` 6, `business` 3, `system` 2, `demos` 1, `works` 1.

Inline `style=` attributes in pages and components, top: `works/[id]` 20, `projects/[id]` 16, `bookings/[id]` 12, `c/[handle]` 10, `business/index` 10, `studios/[handle]` 9, `events/[id]` 9, `party/[id]/manage` 7, `services/mine` 6, `party/new` 6, `party/index` 6, `clans/join/[token]` 6, `sign-up` 5, `clans/mine` 5, `SettingsPanes` 4. Many are `margin-top` which a `.stack` or `.pg-sec` spacing rule would remove.

Hairline boxes (`border: 1px solid`): `business` 12, `world` 12, `clans` 7, `works` 1. None in demos, discover, home, sessions, services.

Tracked-caps (`text-transform: uppercase`): `world` 7, `party` 4, `business` 3, `works` 3, `feedback` 1. Those used as section headings, not tiny status tags, break the rule; `world.css` section labels (`.wp__sec`) are the likely ones.

Literal control heights and radii: `Messages.astro` (18 heights, 13 radii), `SiteHeader.astro` (12 heights, 6 radii), `page.astro` (8 heights, 6 radii), `world.css` (radii: 8px x10, 12px x6, 14px x5 against `--r-*`).

Hover without a hover guard: `world.css` 50 `:hover` rules and 1 `@media (hover: hover)`. Sticky hover on phones is likely.

## 4. Copy and placeholders

### Ten worst instructional or redundant lines
1. `network.astro:78` "Find people in World, send a request with a short introduction, and once they accept, message them directly. Your connections are yours: no follower counts, no paid reach." Suggest delete; the empty state says the one next step.
2. `party/new.astro:22` "Pick a work, set a time, and share the link. When you press start, everyone in the room hears it together, wherever they are. It plays live only, with no replay and no download." Suggest: "Plays live only. No replay, no download."
3. `account/moderation.astro:31` "A member reported a person, a studio, a work, a Demo, a session or a post. Hide takes it out of public view; Keep closes the report. Copyright reports need a reply to the person who sent them." Suggest: remove the first sentence; keep the copyright line.
4. `account/access.astro:69` "Who has joined, how far they got and what they are doing. Every number is a real count." The title and the page say this. Delete.
5. `business/index.astro:71` "Studio tools are in early access while we pilot in Birmingham. Bookings are requests you accept or decline. Home studio addresses stay private." Keep the last sentence only.
6. `works/index.astro:54` "Credit the producer, the writers, the engineers and the designer. Members you credit confirm it themselves, and only then does it count on their profile." Keep the second sentence.
7. `services/mine.astro:70`, `services/[id].astro:51`, `projects/[id].astro:96,148`, `business/services.astro:19`: five versions of the payment disclaimer. One shared line: "Payment is arranged between you two. Opus does not handle or guarantee it."
8. `party/[id]/manage.astro:40` "MP3, M4A, WAV, FLAC or OGG, up to N MB a track. Files are private, play only while the party is live, and are deleted a day after it ends. ..." Party is deferred; do not spend time here.
9. `discover.astro:315` interests sheet: "From what you pick here, your specialty, city, genres and connections. Private Demos, messages and files are never used, and taps are not tracked." Suggest: "Based on your profile and what you pick here. Private Demos and messages are never used."
10. `future.astro:151,169` the calendar feed explanations (two paragraphs of 30 words). Future is unlinked; only matters if it returns.

Also: `account/moderation.astro:49`, `account/access.astro:189` (admin, tolerable), `DemoPost.astro:440` (privacy, shorten only), `account/discord.astro:90`.

### Headings over one obvious thing
- `world.astro` "Sessions" with an "All" link and "For you" with a "Discover" link: fine. "My Opus" (permanent doors) is a heading over a list of doors that are the page's content.
- `works/index.astro:37` "Your work speaks for itself." (visitor marketing, `<h1>` outside `.pg-title`).

### Placeholders and deferred entries visible to members
- Settings, Home tiles, rail and drawer: no "Coming soon" found. `connected.astro:4` records that it was removed.
- `account/discord.astro:71` "Opens here soon" is a member-facing placeholder in a row. Remove.
- `data/site.ts:79,93,108` and `data/products.ts:46,58,70` mark Venues, Airplay and Charts `soon: true`. `SiteHeader.astro:50,119`, `ProductNav.astro:22`, `ProductPreview.astro:17` and `ProductTiles.astro:100,113,128` print "Coming soon" or "Soon". These are the marketing header and homepage, drawn for visitors; while `PRIVATE_EARLY_ACCESS` is on, visitors see the entrance instead. Confirm the signed-in tablet width does not draw `.hdr` (`MobileShell.astro:262` hides it on phones).
- `HomeStory.astro:102,103` two "Upcoming" pills (marketing homepage).
- Deferred links reachable by a member: `world-page.ts:737` "All events" to `/future?tab=our` and `:1886` "All parties" to `/party` (World city card and live strip, only when rows exist); `works/[id].astro:56,57` and `r/[id].astro:110,115` "Host a listening party" to `/party/new`; `AppRail.astro:24` and `MobileShell.astro:31` keep Home lit on `/party`. Listening parties are therefore a live feature reached from three screens. Bogo should confirm that is intended.
- `future.astro` is unlinked from nav (rail `future` key at `AppRail.astro:30` only highlights).

### Every link to /events, and who can reach it

| Surface | Location | Signed-in member reaches it today? |
|---|---|---|
| Desktop rail, More, phone drawer, tab bar | none (`site.ts:185` states Events has no entry) | No |
| Home tiles, Settings | none | No |
| Home "From Opus" "All" | `account/world.astro:203` | Yes, when a Founder-hosted public event exists |
| Home "From Opus" cards | `account/world.astro:207` (event pages `/events/<id>`) | Yes, same condition |
| Marketing header NAV "Events" | `data/site.ts:86-89`, `SiteHeader.astro:14` | Visitors only; hidden for members (`MobileShell.astro:262`, rail on desktop) |
| NAV World group and Venues group "Create an event" | `data/site.ts:82,104` | Same, visitors only |
| Product sub-nav (Events, My Events, Create Event) | `data/products.ts:50-67`, drawn by `ProductNav` | Yes if a member lands on an events page, and on `world/cities`, `network` (visitors only there) |
| Assistant intents | `lib/assistant.ts:43,45,212` ("events?" opens `/events`) | Yes, if the Ask Opus chip is shown for the member |
| Happening pop-up and `/world/happening` | `HappeningPop.astro:39`, `world/happening.astro:91,96` | No (`HAPPENING_ENABLED` false, page redirects) |
| Future page | `future.astro:81,116,122` | No (unlinked) |
| Venues page | `venues.astro:6` | Only from a deferred page |
| Group page events section | `c/[handle].astro:162` | Yes, for groups that host events |
| Discord row | `account/discord.astro:71` text "Its Events show in World" | Text only |
| Shell highlight rules | `MobileShell.astro:31`, `AppRail.astro` keep Home lit on `/events` | Not a link |

To finish "Events out of navigation": the only member-reachable entries are Home "From Opus" (203), the assistant intents, group pages, and `ProductNav` inside events pages. Remove or keep these per section 5.

## 5. Missing states and interaction

- Buttons without `data-busy`: only 13 files use it. Missing on the main submit buttons of `sessions/new`, `start`, `works/add`, `account/profile`, `business/studio`, `services/new`, `opportunities/new`, `account/availability` (uses toasts, no busy), `access`, `moderation`. 47 files contain `await fetch(`; 13 contain `data-busy`.
- Pages with neither `.skel` nor `.state` (excluding redirect and marketing pages): `account/world`, `account/index`, `bookings/index`, `bookings/[id]`, `business/bookings`, `business/customers`, `business/hours`, `business/index`, `clans/mine`, `clans/new`, `c/[handle]`, `events/[id]`, `sessions/new`, `sessions/connect`, `services/new`, `opportunities/new`, `projects/index`, `start`. Many are server rendered with no async state, so the real gaps are lists that can be empty: `bookings/index`, `business/bookings`, `business/customers`, `clans/mine`, `projects/index`.
- `.skel` is used in 13 files, almost all client-fetched screens (World, Messages, Demos list, Studios page, Works add, connected accounts). Right shape.
- Toasts: 36 files call `opusToast`; the 21 inline `textContent = ... fail` patterns are the places still writing errors into the page. They are acceptable if beside the failed field.
- Touch targets under 44px on phones, from literals: `home.css:63` 36px, `discover.css:214` 36px, `demos.css:82,85` 28px, `.sv-state` 24px, `.wk-ex` 20px (tags), `sessions.css:80` 28px (display only). Raw 20px checkboxes: `services.css:59`, `works/[id].astro` x3, `account/profile.astro` x4, `account/page.astro` x3, `DemoPost` x6. Not verified in a browser.
- Hover and focus: `focus-visible` rules exist in `world` 30, `discover` 11, `home` 7, `business` 6, `clans` 4, `demos` 3, `works` 3, `sessions` 3, `services` 2. `system.css:374` sets a global ring on `a, button, select, input` etc. so most pages inherit; local controls built from `div` or `span` with tabindex are the risk.

## 6. Stylesheet health

| Sheet | Bytes | Font sizes | `!important` | Hex | Notes |
|---|---|---|---|---|---|
| world.css | 132,058 | 46 | 17 | 36 | Date-layered overrides; dead score, footer, quick-pill rules |
| system.css | 36,662 | 18 | 2 | 1 | The system, but 18 sizes |
| demos.css | 34,658 | 8 | 1 | 0 | Model sheet |
| business.css | 34,141 | 19 | 3 | 23 | Redefines `.sw`, `.chip` |
| discover.css | 22,071 | 10 | 0 | 4 | Good |
| global.css | 20,514 | 17 | 6 | 9 | Older base; 16 sub-13px |
| signin.css | 19,183 | 11 | 0 | 8 | Approved family |
| works.css | 17,532 | 19 | 1 | 0 | 10 sub-13px |
| tokens.css | 15,916 | 0 | 0 | 123 | Right place for hex |
| clans.css | 15,376 | 11 | 0 | 2 | 7 hairline boxes |
| party.css | 14,418 | 17 | 0 | 14 | Deferred feature, 15 sub-13px |
| feedback.css | 14,047 | 16 | 0 | 1 | Imported by `[handle].astro` only; feature is off |
| home.css | 12,387 | 7 | 0 | 12 | Replace hex |
| product.css | 10,823 | 11 | 0 | 26 | Marketing sub-nav; `--px-*` variables |
| services.css | 9,575 | 6 | 0 | 0 | Good |
| music.css | 8,654 | 8 | 0 | 0 | |
| sessions.css | 8,106 | 9 | 0 | 1 | |
| settings.css | 7,800 | 8 | 0 | 0 | Reference |
| events.css | 5,727 | 9 | 0 | 3 | |
| app.css | 5,681 | 7 | 0 | 0 | |
| portraits.css | 5,154 | 4 | 0 | 0 | Tidiest |
| profile.css | 4,438 | 0 | 0 | 6 | Backdrop palette, legitimate |
| bizhero.css | 3,028 | 8 | 0 | 6 | One page |
| connect.css | 2,760 | 6 | 0 | 0 | One dialog |

Total 460,709 bytes. `world.css` is 29 percent of it. Probable dead rules: `.lp__*` (47 rules in sheets, 2 markup files, the older profile design; check), `.wp__foot`, `.wp__quick`, `.wh__go`, `.hap__*` inline tabs, `.wses__steps`, Opus score rules (3 mentions).

## 7. Shared components to add or extend

| Name | Replaces | Call sites |
|---|---|---|
| `.sw` single definition | `business.css:327-330`, `discord.astro:152`, `.wp__switch` (World), raw checkboxes in profile, page, works, Demo, party | 3 definitions, about 12 hand-made switches, about 30 raw checkboxes |
| `.seg` with optional sliding thumb | `.hj-seg`, `.wp__kinds`, `.vs` ViewSwitcher, `.theme--seg`, `.om__tabs`, `.hap__tabs`, `.dmv`, `.fut__filters` | 8 |
| `.choice` (single-choice radiogroup: chip row or card grid) | `osn__chips` x2 and `osn__pick`, `start` role chips, `pe-pick`, `pg__sw`, `pg__bd`, `dmn__src`, `.chips` | 9 |
| `.chip` single definition in `app.css` | `business.css:272-275`, `.dv-chip`, `.wp__chip`, `.chip` in `HomeStory` | 4 |
| `.stack` and `.pg-sec` spacing utilities (`--s-*` gaps) | inline `margin-top` in about 150 inline styles | about 60 of the 150 |
| `.tabs` used everywhere (add a `--scroll` modifier for `biz__tabs`) | `.biz__tabs`, `.om__tabs`, `.hap__tabs`, `.hj-strip`, `.dmv` | 5 |
| `.menu` trigger and popover helper (`data-menu-open`) | `.om-menu`, `.theme__menu`, `nwc__more`, `ca__menu` handlers, `dmp__menu` script | 5 |
| `.pay-note` (one component, one sentence) | five payment disclaimers | 5 |
| `.tag` (13px status tag) | `.wk-ex`, `.wk-show__tag`, `.sv-state`, `.paid`, `ds-pill` | 5 |
| `.field` + `.select` as `<select>` with arrow, and `.seg` for 2 to 4 options | 35 `<select>` in 18 files; options of 2 to 4 (release kind, role, mode) become `.seg` | 8 of 35 |
| Busy wrapper `opusBusy(btn, promise)` in `ui.ts` (sets `data-busy`, restores, toasts error) | hand-set busy and `textContent` errors | 47 fetch files |
| `.sheet` variant for the connect dialog | `.cdlg` (`connect.css`) | 2 |
| `.chart` primitives (bar, sparkline) | `ea__chart`, `ViewsChart.astro`, `.cu__bar`, `.hbar` | 4 |

## 8. Mechanical fixes (ordered by impact)

- [ ] `business.css:327-330`, `discord.astro:152`: delete the local `.sw` and let `system.css` apply. Affects every Business switch (hours, services) and Discord.
- [ ] `business.css:272-275`: delete the local `.chip`; use the `app.css` one.
- [ ] `WorldApp.astro:183-185`: change the three `label.wp__switch` to `.sw`; remove the 10 `.wp__switch` rules from `world.css`.
- [ ] Add `data-busy` and a toast to the submit buttons of `sessions/new`, `start`, `works/add`, `account/profile`, `business/studio`, `services/new`, `opportunities/new`, `access`, `moderation`.
- [ ] Replace the hex values in `home.css` (12), `world.css` follow button and overlay (about 15), `business.css` (23) with tokens; where there is no matching token (`#3fae6a`, `#d1604d` in `business.css:220-221`) use `--c-live` and `--c-danger` or `--now`.
- [ ] Remove dead rules in `world.css`: `.wp__foot`, `.wp__quick`, `.wh__go`, Opus score block, and verify `.lp__*` before deleting from `[handle].astro`. Expect roughly 4 to 6 KB.
- [ ] `works/[id].astro` (20), `projects/[id].astro` (16), `bookings/[id].astro` (12), `business/index.astro` (10), `c/[handle].astro` (10), `studios/[handle].astro` (9): move inline `style=` to classes or `.stack`.
- [ ] `[handle]/links.astro`: remove the `font-weight: 300`.
- [ ] Raise `home.css:63` `.hj-seg button` and `discover.css:214` `.dv-chip` to `var(--h-ctl)` under 760px.
- [ ] Remove "Opens here soon" in `account/discord.astro:71`.
- [ ] Replace sub-13px font sizes with `--fs-meta` in `global.css` (16), `works.css` (10), `feedback.css` (9) where the element is read text; keep 11px for tab labels and tags.
- [ ] Add `@media (hover: hover)` around the 50 `:hover` rules in `world.css` (mechanical, wrap the blocks).
- [ ] Move `clans/mine`, `clans/new`, `clans/invite/[token]`, `clans/join/[token]`, `sessions/new`, `account/photos`, `account/profile`, `bookings/[id]`, `world/cities` from `.app__wrap` to `.pg`.
- [ ] Shorten the ten lines in section 4 (no layout change). Replace the five payment disclaimers by one `.pay-note`.
- [ ] Confirm and delete unused legacy pages and components: `home.astro`, `me.astro`, `directory.astro`, `releases.astro`, `music.astro`, `musicians.astro`, `organizations.astro`, `Journey.astro`, `WorksProfile.astro`, `src/legacy/`.
- [ ] Add `.state` empty states to `bookings/index`, `business/bookings`, `business/customers`, `clans/mine`, `projects/index`.

## 9. Needs Bogo's decision

1. **Events.** Home "From Opus" links to `/events`; the assistant and group pages also reach it. Options: (a) remove Home's "All" link and keep event cards linking to their own pages; (b) leave as is; (c) drop "From Opus" until events exist at volume. Recommendation: (a), and drop the `/events` and `/events/new` assistant intents so Events has no entry at all.
2. **Listening parties.** Reached from World, Works and release pages though the product is not in the information architecture. Options: hide the three entry points until Party is decided; keep. Recommendation: hide the entry points, keep the pages.
3. **World stylesheet.** 132 KB and 1601 lines in date-ordered layers. Options: (a) rule-by-rule consolidation on a preview where the map renders, (b) split into `world-panel.css`, `world-card.css`, `world-map.css` without changing rules, (c) leave. Recommendation: (b) first, then (a) per file. Needs a visual pass, so it should be its own thread.
4. **Bookings, Cities, Studios as places.** `Your bookings` is `/account/bookings` and `/bookings`; `My Cities` is `/world/cities`. Options: bookings under Studios (the Business surface) with one list; cities as a Settings row. Recommendation: one bookings page under Studios (member and owner views), My Cities as a Home tile only.
5. **Business index.** One URL serves marketing (hero, own `<h1>`, `bizhero.css`) and the owner dashboard. Options: split into `/business` (dashboard, `.pg`) and `/business/list` (marketing); keep. Recommendation: split.
6. **Profile editors.** `/account/profile` (identity), `/account/page` (look, links) and `?edit=1` (sections, Featured). Options: fold `/account/page` into the in-page editor; keep three. Recommendation: fold; `?edit=1` already owns Featured and sections.
7. **Segmented controls with a thumb.** `.wp__kinds` slides; `.seg` does not. Options: add the sliding thumb to `.seg` and use it everywhere; keep World's as the one exception. Recommendation: add the thumb to `.seg`.
8. **Connect dialog (`.cdlg`) and lightbox (`.lbx`).** Options: make `.cdlg` a `.sheet`; keep the lightbox as the one named exception. Recommendation: do both.
9. **Messages.** Largest code gap on a daily screen. Options: dedicated pass onto `.tabs`, `.menu`, `.rowi` tokens; or leave until Messages is next refined. Recommendation: its own pass this week; do not sweep.
10. **Feedback, Party, Future, Events sheets** (about 40 KB: `feedback.css`, `party.css`, `events.css`, and `future.astro` inline styles). Options: delete the unreachable ones (`feedback.css`, the `/feedback` pages); keep. Recommendation: delete Feedback's CSS and pages if Bogo agrees the feature is retired; keep the rest dormant.
11. **Type scale.** `system.css` itself uses 18 sizes. Options: collapse to the scale and let feature sheets follow; leave. Recommendation: collapse, then lint for any `font-size:` that is a literal in feature sheets.
12. **Native `<select>`.** 35 across 18 files. Options: keep native for long lists (time zone, roles) and use `.seg` for 2 to 4 options; native everywhere. Recommendation: the first.

## 10. Method and limits

Read: CLAUDE.md design sections, `system.css` class list, the Settings reference, and the pages named in the brief. Counted with grep over `src/styles`, `src/pages`, `src/components`, `src/scripts`. Counts of font sizes include `<style>` blocks in `.astro` files only where noted. Not checked: rendered layout, dark and light differences, Safari behaviour, touch target actual sizes (padding can enlarge hit areas), copy inside `world-page.ts` strings beyond the lines cited, `src/lib/notice.ts` wording, and any page not named in the brief.
