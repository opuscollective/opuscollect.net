# Studios in World: commercial opportunities (for the Business milestone)

Written 2026-12-08 during refinement milestone 2. Nothing here is built. No sponsored placement, no paid ranking, no fabricated demand. Opus earns when a studio earns (Bogo 2026-11-22: free to list, a commission on bookings later).

## The journey today
1. **Discover**: Studios shelf on a city page, the Studios tab, search, the map. Card: photo, name, city, Open now / Closed when hours are set.
2. **Explore**: the slide-out card, then `/studios/<handle>` (services, hours, gallery).
3. **Connect**: Message, or request-to-book a service. The owner answers in `/business`.
4. **Create**: "Open a session here" starts an in-person session at that studio.

## Where it falls short
- A studio is a static listing. Nothing on its card says what happened there this week, so two studios in one city look the same.
- In-person sessions held at a studio do not show on the studio's page or card, although Opus already stores the link (`open_sessions.studio_profile_id`).
- Works made at a studio are not connected to it. A studio's best proof (records made in its rooms) is invisible.
- Availability is hours only. "Open now" is not "has time tonight".
- The owner has no reason to come back daily: bookings are the only event in `/business`.
- Sessions is remote-first, so the bridge from a remote session to "let us finish this in a room" does not exist.

## Opportunities, in the order I would build them
| # | Opportunity | What it is | Needs |
|---|---|---|---|
| 1 | **Sessions at this studio** | The studio page and card show upcoming and recent public sessions held there, with the people in them. Real rows that already exist. | A query, no migration |
| 2 | **Made here** | A work can name the studio it was made at; the studio page lists them with covers and credits. The studio becomes part of the credit graph. | One column or credit role; migration |
| 3 | **Open time** | The owner posts specific free slots ("Tonight 8 to 12, Room B"); the card says "Open time tonight"; one tap to request it. | Uses booking slots; small migration |
| 4 | **Take it to a room** | From a live or ended remote session: "Book a room for this" lists studios in the host's city with open time, the session's people prefilled. | 1 and 3 |
| 5 | **Studio updates** | Short posts from the studio (new gear, a room photo, a finished record) on its page and in the city shelf. | Posts table exists; Feed is deferred, so page only |
| 6 | **Studio hosted sessions** | The studio itself hosts an open session (a writing night, a mixing clinic). Shows in Sessions and on the map like any other. | Host as a studio profile |
| 7 | **Bookings with payment** | Deposit or full payment at request, Opus commission, refunds. Turns on the revenue model. | Payments provider, policy; Bogo's decision |
| 8 | **Business insight** | For the owner: profile views, requests, sessions held, repeat customers. Honest numbers, private to the owner. | Counting views; migration |

## Principles to hold
- Order in lists stays distance and activity. A studio never pays to be first.
- A commercial signal must be a fact: a real session, a real work, a real open slot.
- Studios stay rectangles with photographs; people stay circles. A studio's page should show the people who work there as circles.
- Payments must not look built before they are.

## Bogo's direction (2026-12-09)
- Studios and Opus Business are fundamental to the revenue model and get **their own dedicated milestone**. The philosophy is "value, value, value": studios are active participants with reasons to open Opus regularly, update their presence, say when they are available, celebrate work made in their rooms, and get business.
- He sees particular value in **Open time**, **Studio updates** and **Made here**.
- **Sessions at this studio** is approved as a direction, on condition that the visibility and privacy of those sessions is respected (public sessions only; invite-only sessions, addresses and links never appear).
- **Made here** is to be explored as **mutual confirmation between the creative and the studio**, never a one-sided claim.
- Not now: no pricing change, no payments, no new commercial policy. None of this is built in Milestone 3.

## What profiles and works already leave room for (Milestone 3)
- **Made here fits the credit model.** A credit is already a row on a work (`release_credits`: `role`, `user_id`, `status` of confirmed / pending / declined, `created_by`, `responded_at`). A studio can be credited the same way: a row naming the studio's profile with a "made at" role, created by the creative and confirmed by the studio's owner, or the other way round. The confirm and decline flow on My Works ("Credits waiting for you") is the same flow a studio owner would use. That needs one migration (a studio reference on the credit, or a small `release_places` table) and Bogo's OK; nothing was added now.
- **Where it would show**: on a work's page as one line with the studio as a rectangle (places are rectangles, people are circles), on the profile's work rows next to "With <person>", and on the studio's page as the works made there. The profile's sections are driven by one ordered list (`order` in `[handle].astro`), so a studio line is an addition to a row, not a new layout.
- **People at a studio**: the shared Person component (`src/lib/person.ts`) is what a studio page should use for staff, session hosts and the people on works made there.
- **Sessions at this studio** only needs a read of existing public session rows that carry `studio_profile_id`.

## Questions for Bogo
- Is 1 (sessions shown on the studio) fine to build in the Business milestone without waiting for payments?
- Should "Made here" be claimed by the member, by the studio, or need both?
- Commission: on the booking total or the deposit, and who pays the processing fee?
