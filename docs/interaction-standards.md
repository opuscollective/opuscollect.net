# Interaction standards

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
