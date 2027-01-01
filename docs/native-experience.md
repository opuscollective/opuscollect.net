# The Opus Native Experience: viewport and interaction

Bogo, 2026-12-31 (8:47 PM CT), permanent. "Opus should feel like a premium native application running inside the browser, not a traditional website." It applies to every screen we build, redesign or check. It stands beside `interaction-standards.md` (what a person should feel) and `opus-motion-system.md` (how things move); this file is about the screen itself.

## 1. Every screen is one of three kinds. Decide which before drawing it.

| Kind | Which screens | The rule |
|---|---|---|
| **Focused** | Starting or joining a Session, the active Session lobby, sign-in, creating an account, each onboarding step, Welcome, recording an idea, playback, confirmations, focused creation | Fits entirely in the window. No page scrolling in ordinary conditions |
| **Content** | Home, profiles, Search, Sounds, libraries, results, Credits, Notifications, past Sessions | Scrolls naturally. Coming back restores the exact place and state |
| **Workspace** | World, Messages, studio workspaces, calendars, future tools | The shell holds still and its regions scroll on their own. Never two regions competing for the same gesture |

A focused screen that cannot fit is usually two screens, or has settings that belong in a sheet.

## 2. Compose from the height as well as the width

- **`--stage-h`** (`tokens.css`) is what a screen can really use: the window as it is now, less the top bar, tab bar, running Session, player, home indicator and keyboard. A focused screen is `min-height: var(--stage-h)` and takes no page padding of its own. Never write `100vh`, `100svh` or a bar's height by hand.
- Spacing, pictures and display type are `clamp(smallest, a share of --stage-h, largest)`. `room.css` (the lobby) is the worked example.
- **When height runs short, give way in this order**: space between things, the size of pictures, decoration. Never words, targets or the main action.
- Short and wide (a phone held sideways, a zoomed window): two halves side by side, not a tall column cut off.
- **Never hide overflow to make a screen "fit".** Use `min-height`, never `height`. With very large text or a tiny window the page scrolls and everything is still reached.
- 200% zoom is the same thing as a window half the size. Test it as one.

## 3. Hold still

- Whatever can change (an error, a hint, a restored draft, a longer name) has its place kept from the first paint. Messages take turns on one line instead of pushing the screen.
- The server draws the finished layout. Scripts add behaviour, not pieces.
- More choices open in a sheet, a popover or a menu. They never lengthen a focused screen.

## 4. Composed on purpose

Centre by eye, not only by number: the group sits a little above the middle. Judge the whole picture with the navigation in it. Empty space is a choice, never what was left over. Monochrome, confident type, glass only on what floats, no boxes around boxes.

## 5. Native to the device

Mouse, keyboard and trackpad on a desktop; touch, reach and one hand on a phone; both on a tablet. Targets are 44px. A phone is never the desktop made narrow, and a tablet is never the phone made wide.

## 6. 60 Hz to 240 Hz

- Answer the press in the same frame. Move `transform` and `opacity` only, with the motion tokens, so motion runs at whatever rate the display has.
- A change can be changed again halfway: start from where things are on screen now (`settle` in `session-start.ts`).
- What exists in both states travels; it does not fade out and in.
- Fetch ahead, reuse what is known, keep state across navigation. Optimistic only where a failure can be taken back (`interaction-standards.md` lists what never is).
- No loading screen that is not needed, no white flash, no layout shift, no waiting for show. Reduced motion is complete, not broken. **Performance is a design requirement.**

## 7. The eleven questions (part of "done" for every screen)

1. Is scrolling necessary here?
2. Does it answer to the height?
3. Are the essential controls reachable at once?
4. Is it balanced at the size it is really seen?
5. Is it usable with larger text?
6. Does the keyboard cover a control?
7. Does leaving and coming back keep the state?
8. Does anything shift that need not?
9. Does it feel immediate?
10. Is it native to this device?
11. Does it meet the premium standard?

Answer them **on the rendered screen**, not from a build or a passing test: desktop, laptop, phone, phone sideways, tablet, 200% zoom; light and dark; real, empty, long-named, full and failed states. Say what was a real device and what was emulated.

```
node scripts/qa-viewport/lobby.mjs  <out>   # Start a Session: 16 sizes, both kinds; THEME=dark,light
node scripts/qa-viewport/still.mjs  <out>   # it holds still: invites, names, errors, drafts, sheets, keyboard, larger text
node scripts/qa-viewport/room.mjs   <out>   # lobby into the open room (simulated Discord; run alone)
node scripts/qa-viewport/audit.mjs  <out>   # every focused screen and workspace: how far from fitting
```
`room.mjs` opens real Sessions in the local database, and a member may open 20 a day.

## 8. Judgement

Look for the problem before he does, say when a suggestion would make a screen worse and why, and name what a choice costs.

## Audit, 2026-12-31 (local Chromium; pixels taller than the window)

| Screen | 1440x900 | 1366x625 | 390x664 | 844x390 |
|---|---|---|---|---|
| Start a Session, online and in person | 0 (was 84 / 116) | 0 (was 103 / 391) | 0 (was 64 / 335) | 0 (was 304 / 611) |
| The open room | 0 | 0 | 0 (was 82) | 0 (was 204, controls over Join call) |
| Sign in | 0 | 103 | 4 | 286, button below |
| Create an account | 0 | 17 | 0 | 201, button below |
| Forgot password | 0 | 0 | 0 | 125, button below |
| After setup, "Your page is live" | 122 | 397 | 491 | 722, button below |
| New Sound, choosing a type | 0 | 88 | 541 | 438 |
| Add a work, Invite | 0 | 0 | 64 | 58 to 71 |
| World | 0 | 0 | 0 | 180 |
| Messages | 0 | 0 | 0 | 0 |

**Refine in this order, when each surface is next worked on:**
1. **Sign in and Create an account** on short laptops and phones held sideways. It is the first screen anyone sees, and only needs its own spacing to follow `--stage-h`.
2. **"Your page is live".** Two moments on one page (the page is live; what first). Make it two steps, each of which fits.
3. **New Sound, choosing a type.** Eleven cards are 541px too tall on a phone. Lead with the two groups, or a tighter list.
4. **Add a work and Invite**, 64px on phones: exactly the tab bar's height, counted twice. Move them to `--stage-h`.
5. **World held sideways**: the page scrolls as well as the panel, which the workspace rule forbids.

While another Session is already running, its bar takes 74px. Start a Session still fits on ordinary phones; In person on the smallest phones and on a phone held sideways then scrolls by 22 to 98px, with everything reached.

The first iPhone SE held sideways (568x320) scrolls about 200px too: too short for the tall layout, too narrow for two halves. Everything is reached.

Not measured: each setup step for a brand-new member, Connect Discord (the fixture is already connected), playback, recording.
**Not verified anywhere: Safari, a real iPhone or iPad, a real keyboard (simulated through `--kb`), a 120 Hz or 240 Hz display.**
