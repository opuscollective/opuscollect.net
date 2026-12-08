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

## Questions for Bogo
- Is 1 (sessions shown on the studio) fine to build in the Business milestone without waiting for payments?
- Should "Made here" be claimed by the member, by the studio, or need both?
- Commission: on the booking total or the deposit, and who pays the processing fee?
