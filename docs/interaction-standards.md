# Interaction standards

The screen itself (what fits, what scrolls, what holds still) is `native-experience.md`, with eleven questions of its own. Both are answered before a screen is done.

Permanent rules for every Opus screen, whoever builds it. They add to the design standard in `CLAUDE.md`.

**Words.** Say what a button does ("Publish sound"). One name per thing. Errors say what happened and what to do next. Empty states offer one real step.

**Forms.** The label is above the field and stays there; a placeholder is an example, never the label. Mark what is optional. An error stands beside its field, is tied to it with `aria-describedby`, and the first one is scrolled to. Nothing typed is ever lost to an error. One-time codes accept paste, with spaces. Draft long writing (`keepForm`), never passwords, codes or files.

**Controls.** One filled action per view. 44px targets on phones. A control that is working keeps its size, says so (`data-busy`) and takes no second press. A form's button is never dead: pressed too early, it says what is missing and goes there. Destructive actions confirm, or offer Undo when they can be undone; never both.

**Lists and data.** Tabular figures for anything that changes. Real counts only. A filter answers in place, says how many are left, and keeps its state in the address. Loading more happens by itself and always has a button for when it fails.

**Navigation.** Back undoes the last step and returns to the same place. A place keeps its address. Selection is a surface, never an underline.

**Gestures.** A swipe or a drag always has a visible control that does the same thing. Reordering works with arrow keys and with buttons, and says the new position aloud.

A gesture never starts within 24 pixels of the screen's edge, never takes a vertical scroll, and can always be let go of without an effect.

**Hover** may reveal, never be the only way. Touch gets the press.

**Access.** WCAG 2.2 AA: visible focus, focus returned when a sheet closes, live regions for results that appear, 200% zoom without loss, no information by colour or motion alone.

## The nine principles

Bogo, 2026-12-25, permanent. They apply to the website, phones, the installed app, Discord, onboarding, Sessions, Profiles, Messages, Settings and any future commerce. His words: "practical design heuristics", not "rigid numerical rules or excuses to introduce unnecessary features". The rules above and the ones below are one standard; where a line already exists above or in another document, it is linked and not repeated.

1. **Familiar first (Jakob).** Navigation, search, messages, settings, media and forms work the way people already know. Originality is for what only Opus has: World, Sessions, Sounds, the profile. If a control needs explaining, use the ordinary one.
2. **Fewer decisions (Hick).** One obvious next action per screen. Ask only what this step needs, start from a good default, and put the rest behind "More options". A question whose answer Opus already has is not asked. One destination has one door per screen.
3. **Easy to reach (Fitts).** Size, position and the thumb decide comfort, whatever size the control is drawn at: `src/styles/touch.css`. The main action sits where the hand already is; destructive ones stand apart from it.
4. **One thing stands out (Von Restorff).** Red is Live and unread, blue is Verified, sage is available, the one filled button is the next action. An accent used for decoration costs every accent its meaning, so navigation colour never competes with notifications, artwork or status.
5. **Answer at once (Doherty).** Acknowledge every press immediately, then do the work. Measure it. What may be optimistic, what never is, and the numbers: `docs/perceived-performance.md`. Never a delay for the sake of an animation.
6. **Group, don't count (Miller).** Group by meaning, keep labels visible, keep what was chosen on screen, and carry context from step to step. There is no magic number of items.
7. **Honest progress (Goal-Gradient).** For onboarding, profiles, uploads, release preparation, development pathways, event registration, studio bookings and learning.
   - Count real things that exist: "2 of 5". Never a percentage that means nothing, and never a step the person will not meet.
   - Optional is written on it, and stays optional. A list of steps can be put away for good and disappears when it is done.
   - Something sent and unanswered is under way, not done.
   - No streaks, deadlines that are not real, guilt, or reminders to finish.
8. **Craft is usability (Aesthetic-Usability).** Type, icons, optical alignment, depth, motion, contrast, spacing, density, and the empty and error states, on phones first. Atmospheric Black and Soft Graphite: `docs/visual-identity.md`. Looking good never excuses being unclear.
9. **End well (Peak-End).** The moments that matter: onboarding finished, the first profile, the first Sound, the first connection, the first Session, joining a collaborator, completing a Session, receiving feedback, publishing work, completing a verified booking. Each gets one restrained confirmation, once (`docs/opus-motion-system.md`), and then one natural next action. No dead ends, forced interruptions or promotion.

## Before anything ships: nine questions

Answer them on the rendered screen, at 390 and 1440, during the ordinary browser check and in every independent design review. A "no" is a finding, not a discussion.

1. Can a first-time user understand this immediately?
2. Is the primary action obvious?
3. Are unnecessary decisions removed?
4. Is the interaction physically comfortable?
5. Is important information visually distinguishable?
6. Does the application respond immediately?
7. Does the user understand their progress?
8. Does the experience feel professionally designed?
9. Does it end with a useful and satisfying outcome?

Whether a feature should exist at all is a different question, asked first: the product acceptance principle in `CLAUDE.md` (The Opus Discord as part of Opus).

## What all of this is for

Four dimensions: **visual identity** (how Opus looks), **interaction and motion** (how Opus responds), **product psychology** (how Opus makes people feel), and the most important, **creative outcomes** (what people accomplish because Opus exists). Bogo: "I want someone to spend two hours inside Opus and walk away with a new collaborator, a better record, a clearer release strategy or an opportunity they didn't have before. That's the experience we should optimize for." When two of them disagree, the creative outcome wins. Time spent is never the goal.
