# Opus and Opus Collective

Bogo, 2026-12-31: "Opus is the world. Opus Collective is the founding community. Birmingham is where it all began."

| Name | What it is | Where it is used |
| --- | --- | --- |
| **Opus** | the platform | the product, everyday wording, the app |
| **Opus Collective** | the founding community, an organisation people belong to | its page, its landmark, membership, the welcome, official and legal wording, the wordmark |
| **Birmingham** | a city people explore and follow | its own ring, name and card in World |

Never replace one name with the other across the code. Ask which of the two the sentence is about.

## Membership
- **Completing a profile makes someone a member.** There is no application, invitation or join button, and Discord has nothing to do with it.
- `org_memberships (org_id, user_id, joined_at, source, welcomed_at)`, migration **0058**. The primary key is the pair, so it happens once. Another organisation is another `org_id`: nothing about the table is particular to the Collective.
- `joinCollective` (`src/server/collective.ts`) runs where a profile is published. It can never make a publish fail.
- **It grants nothing.** No access check, role or admin rule may read the table; `tests/collective.test.ts` fails if another server file does. It holds no place and no presence, and sends no notification.
- It follows the profile. One that is taken down is not shown as a member; the record and its first date are there when it comes back. Deleting the account deletes it.
- **Members from before 0058**: `scripts/collective-backfill.sql`, run by hand after review. It counts first, only adds rows, can be run twice, and marks the welcome as seen, so nobody already here gets it. Production had 4 people to add on 2027-01-01.
- The welcome is due once, within a day of joining (`welcomeDue`, `markWelcomed`).
- Without 0058 the code behaves as if the table were empty: the page still says who is a member, because that is read from the profile.

**To release**: apply 0058, deploy, run the backfill. Rolling the code back needs nothing; the table can stay.

## The numbers (`/collective`, `/api/collective`)
Members only, never cached by a browser, the same for everyone (a number that moved with who you have blocked would give that away). World's own number stands beside a list, so there it leaves out whoever the reader never sees.
- *Creatives worldwide*: the people World lists. Not accounts.
- *Countries*: only places members show. Not said at one.
- *Online now*: leaves out invisible members. Not said at one, which is the reader.
- *Live Sessions*: public ones only. Not said at zero.
- *Based in Birmingham*: members who show Birmingham. Said on its own, because living there and belonging are different things.

Announcements, events and community activity are not drawn: there is nothing real to put in them yet.

## The landmark
- `src/scripts/world-landmark.ts`, drawn by every World map. Its point is the city's own (`COLLECTIVE.founded`), **never an address, and never taken from anyone's profile**. It is gone past zoom 12.6, where a pin would claim a street.
- Globe: a small plate. Region: larger. City: with its name. It stands off the city's point on a fine stem, on the side with most room, clear of the city's card, ring, name, the zoom control and the phone's row of cards.
- The plate looks like frosted glass and is a still gradient, because it moves with the map. The one ambient motion is a slow ring, Fluid only.
- It opens into its card from the plate itself. One card at a time. A key moves to the button; a finger does not draw a ring.
- In List, which has no map, it is a row above the people; searching for it finds it.

## Hidden: Groups (`GROUPS_ENABLED = false`)
Gone from World, search, filters, sign-up, profiles, the assistant, Settings and creation. **Kept working**: group conversations, invitations and join links already sent, `/c/<handle>` for its own members, every table and permission. Turning the switch on brings it all back. Groups are meant to return as Organisations.

## Reserved, not built
Organisation profiles run by their own members, several organisations at once, joining or leaving one, announcements, organisations in search. The table and the page leave room; nothing else should be built for it before it is needed.

## Side bar name
`RAIL_BRAND` in `site.ts`: `full` (the stacked wordmark, worn today), `mark`, `opus` (the monogram and "Opus", where Bogo is heading). He asked to see it before it replaces anything. All four are on `/lab/collective`.

## Checks (local only)
`scripts/qa-collective/verify.mjs` (membership, backfill, privacy of the counts, Groups), `landmark.mjs` (the map, desktop and phone), `tests/collective.test.ts`, `scripts/qa-world/privacy.mjs`. Chromium only: Safari, a real iPhone and the street map behind the landmark are not verified.
