# Opus on phones

Built 2026-12-25 for Bogo's brief: "It should feel like a premium application that happens to be accessible through the web"; "Do not simply implement my suggestions literally." Preview only until he approves.

## The bar
Home, Search, World, Sessions, and **your own picture**. One tap to your profile from anywhere; Settings is the button at the top of it. No words under the icons (names stay for screen readers). Beside it, the round plus.
- **"Discover" is Search**: he merged the two on 2026-12-23 and the page is unchanged.
- **Sounds left the bar.** It is reached from Search (its own scope), from Library on your profile, and from the plus (Upload sound, Record idea). Search is lit while you are in Sounds. Tablets and desktop keep it in the bar.
- The player and the Session in progress stand on the bar in the same glass, one above the other, and never cover its targets.
- Pages under your profile (Settings, Works, Bookings and so on) light your picture and have Back.

## The top
No solid bar: the mark or Back at the left, one glass capsule at the right (bell, messages). A page's name appears once its heading has scrolled away.

## The profile
Picture and name, then role and city, bio, connections and whether you are open to work (one tap to ask, or to set it if it is yours), actions, then the work. The Founder label and the gold are gone for everyone; `profiles.distinction` stays in the database and still implies Verified.

## Rules
- Targets are 44px even when the drawing is 40 (`touch.css`).
- A tab returns to where it was left. Page changes fade, they do not slide.
- `scripts/qa-mobile/shell.mjs` checks all of this at 320, 375, 390, 393, 414 and 430.

## Friction found and still open
- World's map, a Session's room and the studio tools kept their layouts; only their materials changed.
- Sounds pages and Apple previews still use their own players, so they stop when you leave the page.
