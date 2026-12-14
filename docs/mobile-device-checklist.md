# Real iPhone check (five minutes)

Chromium emulation cannot show Safari's toolbar, the keyboard or rubber-band scrolling. Walk this list in Safari on an iPhone, signed in, light or dark. Each line is one thing to do and what "good" looks like. The automated half is `scripts/qa-mobile/reach.mjs`.

1. Open Discover, scroll slowly up and down. The address bar shrinks and returns; nothing jumps, the top bar and tab bar stay put.
2. Open Settings (`/account`) and scroll to the very end. The last row is fully above the tab bar and the home indicator.
3. Repeat on Works, Groups, Business and a profile (`/<handle>`): the last button or link can be tapped.
4. Tap the menu button. The drawer slides in smoothly; the page behind does not scroll when you drag on the dim area. Close it: the page is where you left it and focus is on the menu button.
5. With the drawer open, press Back (or swipe from the left edge). The drawer closes and you stay on the same page.
6. In the drawer, check that the last row (Sign out) is reachable without the toolbar covering it. Rotate to landscape and check again.
7. Open any sheet (profile "···" then Report). It rises from the bottom with its handle; drag it down to close; it eases out.
8. With a sheet open, try to scroll the page behind it: it must not move. Close the sheet: the page is where it was.
9. Open a sheet and press Back. The sheet closes, the page stays.
10. In a tall sheet (Report, with the note field) the last button can be reached by scrolling inside the sheet.
11. Tap a text field (Edit profile, any field). The page does not zoom in, the tab bar steps aside, and the pinned Save bar stands just above the keyboard, never over the field.
12. Type a long text in a field near the bottom of a page: the caret line stays visible above the Save bar and the keyboard.
13. Save something that shows "Saved": the toast sits above the pinned Save bar and the tab bar, not on top of them.
14. Double-tap a button or a tab quickly: no zoom, no delayed tap. Swipe a horizontal row (Discover): the page does not also scroll sideways.
15. Look at a profile with a very long name and a Demo with a very long title: both end in an ellipsis or wrap inside the screen; nothing is cut off or pushes the page wider.
16. Signed out (private window): the footer on sign-in and sign-up shows no Discord link while Discord is not set up.

Anything that fails: note the page, the iPhone model and iOS version, and a screen recording if you can.
