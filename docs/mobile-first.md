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
