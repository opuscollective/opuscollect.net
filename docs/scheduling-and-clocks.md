# Studios, clocks and scheduling (2026-12-25, preview only)

Bogo: "Selecting a studio should never imply a confirmed reservation without an actual booking." "Make World and Sessions feel like two interconnected parts of the same experience." "As polished and effortless as scheduling an event in Apple Calendar."

## What is built into the product
- **Studio search in Start a Session** (`studio-pick.ts`, `findStudios`): the studios World lists, for the chosen city first; by name, city, state or country. A row is picture, name, place and the Verified seal; the eye opens a look at it over the form, so the draft is never lost. Choosing one says "Not booked by choosing it." with a link to request a booking when the studio takes them. A place that isn't on Opus is simply typed, with an address only people who are in can see. "Your studio? List it on Opus" is one quiet link. A studio that hides its city, or whose owner is blocked, removed or unconfirmed, is not offered.
- **One day-and-time control** (`WhenPicker.astro`, `mountWhen` in `when.ts`, rules in `src/lib/when.ts`): closed it reads "Tomorrow, 7:00 to 9:00 PM · 2 hrs". Open it is a calendar beside three wheels on a desktop and a bottom sheet on a phone. Times can also be typed ("9:30pm", "21:30"). Lengths are 30 min, 1 hr, 2 hrs and Custom (15 minutes to 12 hours), past midnight included. Used by Sessions, session requests, proposed times and listening parties. Weekly hours in Availability are ranges, a different thing, and keep their own control. Events are off and were left alone.
- **Whose clock**: in person, the studio's (or the city's). Online, the host's own city. When that is not the clock of the person looking, their own time is said under it, and so is each invited person's.
- **World**: a city says its local time and how far from yours it is; city suggestions carry the time; a profile card adds it only when it differs from yours.

## Zones
`src/lib/tz-any.ts` turns a public city point into a zone (`@photostructure/tz-lookup`, in the bundle, no service). The hour itself always comes from `Intl`, so daylight saving is automatic. Nothing stores an offset.

## Privacy
A member's clock follows the city they chose to show (`publicClock`, `src/server/clock-of.ts`). Someone who shows only a region, or nothing, has no city and no clock anywhere. It is never worked out from a device or from "Now in". An online Session keeps the host's profile city even when they travel; the page says "Your time" to them privately.

## The World Clock playground: `/lab/clock`
A clock among World's controls opens a panel (a bottom sheet on phones): List, Clocks and Compare, add, remove, reorder, a daylight layer that can be switched off, and one slider that moves the clocks and the daylight together. Up to 12 cities, kept in the browser.

To put it in World for good, Bogo decides: the view (my pick is List with Compare; Clocks is the prettiest and tells the least), whether the daylight layer belongs on World's street map or only here, and saving to the account (one private document per member, no migration). Until then nothing in World links to it.

## Checks
`tests/when.test.ts` (rules); `scripts/qa-sessions/verify-place.mjs` (a real browser, desktop and phone). Chromium only. Not verified: Safari, a real iPhone (the wheels above all), a screen reader, real Discord.
