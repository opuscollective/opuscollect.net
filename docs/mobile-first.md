# Mobile first

Bogo, 2027-01-01: Opus "needs to feel like an application somebody would download from the App Store and use every day."
Phases 1 (audit) and 2 (three Homes) are done and wait for his review. **Nothing platform-wide starts before he picks.**

## The three Homes: `/lab/home` (previews and local only)
| | A, Familiar Social | B, Opus Native | C, Content First |
| --- | --- | --- | --- |
| First post starts at (390 wide; the release candidate: 343) | 194 | 234 | 168 |
| People across | 3.8 | 4.4 | 5.3 |
| For You and Following | behind OPUS | a line under the people | behind the mark |
| Create | in the header | beside the bar | in the header |
| Reading down | the header leaves | the header leaves, the bar gets smaller | both leave |

The button at the right edge (a letter) changes theme, how full it is, the selector, the mark and Create, in any mix.
`?x= &t= &n= &b= &f= &p= &bare=1`. Posts, people row, player, Create menu and sheets are the product's own; people, numbers and posts are examples (his Christmas Eve post is real); every `/api` call is answered in the page.

**Recommended**: A, with the choice of feed behind OPUS, the word rather than the mark, Create in the header, and from C the large artwork for a sound.

## D, Connection Driven: `/lab/connect` (Bogo 2027-01-02; previews and local only; not chosen yet)

His words: people, then presence, participation, creation, discovery, and content last. "Keep this exploration separate from production and the existing January 3 release candidate." "Do not implement major architectural or relationship changes until we review the direction together."

- Address: `?n=full|three|new` (connections), `?k=audio|mixed`, `?t=dark|light`, `?f=line|top|menu` (For You and Following under people, over them, or behind OPUS), `?s=1..15` a scenario, `?bare=1` no review button. The round D on the page lists the fifteen scenarios and three changes that happen while a sheet is open.
- Code: `src/data/lab/connect.ts` (example people), `src/scripts/lab/connect/` (`html.ts` markup, `sheet.ts` the surface, `main.ts` behaviour), `src/styles/lab/connect.css`. `HomeMock.astro` answers `/api` in the page for both playgrounds.
- **Home**: people, the two feeds, a waiting request, Live now (one large, two small), Continue (the one swiping row besides people), then posts with "Made for your voice", "People to meet" and "Around Birmingham" between them. Following is posts only.
- **One surface, four steps**: portrait, what they are doing, preview, whole profile. One number `t` (0 to 3) places everything; a spring moves it and a finger can take it at any moment. Never a second sheet. Transform and opacity only. A flick is one step.
- **The main action follows from what is true**: hosting = Request to join, or Join session only when invited or let in; available = Start a session together; producing = Invite to session; offline = Message. A private Session has no name and no door.
- **Computers**: a glance on hover, a card beside the face, a larger card, then the profile beside the side bar.

### Where For You and Following stand
| | For | Against |
|---|---|---|
| Under people (recommended) | People stay when the feed changes, and the control touches what it changes | 44px more before the first content |
| Over people | The first thing read | Reads as if Following also filters the people |
| Behind OPUS (A) | The most room | Following is not seen, so it is not used |

### Followers, following and connections, from the code
| | What it is | What changes it |
|---|---|---|
| Follow | One way, no answer needed. Their posts come to Following | Follow, Unfollow, a block |
| Connection | Mutual, accepted by both | Accept, Remove, a block |
| Message request | One message until accepted | Its own Accept |

They are already independent: own tables (`follows`, `connections`), accepting creates no follow, unfollowing leaves the connection, removing a connection leaves both follows, accepting a connection does not accept a message request. A connection already opens: presence and status, listening if switched on, alerts, connections-only Sounds, messages, adding to a Sound, weight in For You. **No database change is needed for D's relationship model.**

**Follow on accept: recommended no, for now.** It would fill Following on day one, but it would raise public follower counts without anybody choosing to follow, make Following something nobody asked for, and leave a follow behind when a connection is removed. Instead: offer Follow once, as its own press, just after a connection is made. If he wants it automatic, it needs a stored reason on the follow (so it can be taken back with the connection) and a line on the request.

### What is real
| In Opus today (examples here) | Simulated on this page | Proposed, not in Opus |
|---|---|---|
| Connections row, statuses, rings, last active; a card with the right action from a portrait; requests and answers; request to join, invitations; Follow; Live Sessions; the four profile tabs; player, comments, Create | Every answer (let in after three seconds, a Session ending, someone leaving), playing in the page's own player, the room (in Opus the call is in Discord) | The sheet that grows into the profile; artwork for a Session; Continue on Home; "Made for your voice" (needs what a Sound is looking for matched with a specialty); People to meet inside the feed; the hover glance |

Checks: real touch events, the scenarios, 320 to 430 and 1440, dark and light, reduced motion. Chromium only. Recordings: project files, `mobile-home-2027-01-02/`.

## Audit, ranked (local Chromium, emulated phones)
47 screens at 390x844, 320x568 and 844x390: no sideways overflow, no script errors, layout shift 0 except World (0.044).

Small and worth doing for the first cohort:
1. Targets under 44px: World section links (28 high), Search's Connect (32), a comment's Reply (28), Your Opus tabs (36), Sounds types (36).
2. One World field and one on New sound are under 16px, which makes an iPhone zoom in when they are touched.
3. World to Sessions answers after about 475 ms on a slowed processor (other tabs: 40 to 56 ms).
4. A new member's Home puts the first post at about 585.

Later, with the chosen direction:
1. Home: header, people, quick actions and tabs stand before the first post; Create exists in up to four places.
2. Deep pages spend about 110px on an empty bar and then a title; the title can stand in the bar.
3. World: nine type sizes, 69 pieces of text under 12px, 2.3 MB of script.
4. Connected accounts, Invite, My Works, Discord and Services look abandoned when empty.
5. Connections mixes a text link, a button, tabs and boxed cards at the top.

Right already: Back returns to the same place, the lit tab goes to the top, pinch zoom is allowed, scrolling held 60 frames a second in this test, sign-in and the entrance fit one screen.

## Not verified
Safari, a real iPhone, the installed app, the keyboard on a device, sound with the screen locked, swipe back.
