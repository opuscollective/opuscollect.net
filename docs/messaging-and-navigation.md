# Messaging and navigation (2026-12-24)

The standard for the side bar, the phone bar and Messages, what is built, and what is not.

## What was there before
- Messages was a panel over the page: no address, no history, no refresh, no link to a conversation, and a close button in the corner.
- Connection requests and "Accepted your request" rows were mixed into the inbox, and opening Messages marked every notification read.
- The list stopped at 200 conversations. There were no replies, reactions, drafts, search in place, mute, pin or archive.
- The side bar marked the current place twice (a line on its edge and a lit row) and kept its full width beside World and Messages, which need the room.
- A latent fault: `[data-rail]` also matched `<html data-rail="collapsed">`, so with the bar closed the mark of where you are could stay on the old place after a move. Always use `#app-rail`.

## Navigation
- 244px open, 76px closed. Icons 24px, names 15.5px, rows 40 to 46px by window height. Current place = solid icon, heavier name, one quiet surface. Nothing else marks it.
- **Closed by the place, not by the member**: `window.__rail(path)` (inline in `AppRail.astro`) keeps the bar narrow in Messages and World. The member's own choice (`opus.rail.state`) is never written by this. Opening the bar inside such a place is remembered for that place (`opus.rail.in.<place>`). Under 1280px it is always narrow. It is decided before the first paint, and by the `opus:rail` event on a move without a reload.
- The account row and More are one block at the foot. A Founder's row looks like any verified member's.
- Phones: the floating glass bar is denser, icons 26px, the current place is its solid icon, and waiting Sessions are an 8px dot. The bar steps away inside a conversation.

## Messages
- Addresses: `/messages`, `/messages/requests`, `/messages/<conversation id>`, `/messages/g/<group id>`, `/messages/global`; `?to=<handle>` opens or starts the conversation with someone. A conversation that is not yours is the same 404 as one that does not exist.
- Desktop: bar, inbox (about 400px), conversation, and Details only when opened. Up to 860px wide it is one screen at a time.
- **Two kinds of request, never mixed.** Connection requests live in Connections, Notifications and on profiles. Requests in Messages holds message requests only. Accepting a connection opens no conversation and accepts no message request. Accepting a message is not connecting.
- **Message requests** (need migration 0052): someone you are not connected with may send one message. It waits in Requests, counts once on the Messages badge until answered, and its sender is not told that it was seen or declined. Writing back accepts it. A block ends an earlier yes. Members can turn requests off in Messages, "···".
- **Shared things are read as the person looking.** A message keeps a link; the card (`dm-refs.ts`) is made for each viewer on every read. A private Sound or an invite-only Session shows "not available" to someone who may not have it. Sharing never changes who may hear a Sound.
- Sound plays through the shell's player, so it keeps going between pages.
- **Global** is one pinned row. Its unread dot is grey, it can be muted on the device, and it never adds to the Messages count.
- Session button in the header: invite to a Session you host, or start one with them. It uses the existing Session system and its Discord rules.
- Removed (unsent) messages leave no text for anyone, also not in replies and previews.
- Drafts stay on the device and are cleared at sign-out.

## Requests, notifications and counts (2026-12-25)
Following, connecting and messaging are three separate things. No action on one ever does another.
- **A message request** offers Accept and Decline. "···" holds the connection request (accept, send, withdraw), Follow, View profile, Report and Block. If they also asked to connect, one line says so with its own Accept.
- **Notifications can be answered where they are listed** (the panel and Your Opus): `noticeActs` in `src/lib/notice.ts` decides the buttons, `src/scripts/notice-acts.ts` presses them. Connection request: Accept, Decline. New follower: Follow back. Accepted connection: Message. Session invitation: Join, View. One press is one request; something already answered elsewhere says so and leaves. Answered, withdrawn and ended things are not listed.
- **One event is counted in one place.** `GET /api/messages/unread` gives `dm`, `group`, `messageRequests` (added up = the Messages badge), `notifications` (the Notifications badge, connection requests and Session invitations included) and `requests` (only for the Requests tab of `/network`). Opening a request does not answer it: connection requests, Session invitations and requests to join stay counted until answered. Other open tabs follow at once (`BroadcastChannel('opus.counts')`).
- `/network` and its tabs keep working whether or not the side bar links to them.

## Migration 0052
Adds four columns and two tables (`dm_reactions`, `chat_prefs`), changes no row. Until it is on a database the page works for connections: replies, reactions, unsend, mute, pin, archive, delete and message requests are not offered (`messagesPlus`).

## Example conversations
`/messages?sample=0|1|5|25|50|200`, only where `SITE_ENV` is `preview`. Fictional, from `src/data/lab/messages.ts`; nothing can be sent from them.

## Checks (local only)
- `scripts/qa-messages/actions.mjs`: notification answers, request actions, one count per event, badges at 0, 1, 9, 10, 99 and 99+.
- `scripts/qa-messages/verify.mjs`: who may write to, read and see what. `PRE=1` for a database without 0052.
- `scripts/qa-messages/browser.mjs`: behaviour, eleven sizes, both themes.
- `scripts/qa-soft/pages.mjs` and `stress.mjs` for moving between pages.

## Not built
- Files, pictures and voice messages: need private storage rules, limits and a cost decision.
- Typing indicators and editing a sent message.
- Conversations between three or more people outside a Group: needs its own tables, membership and moderation. Groups keep their own chat.
- Searching the words inside messages (search finds people and groups).
- A message unsent far up a long conversation disappears for the other person at their next load, not at once.
- Not verified: Safari, a real iPhone (keyboard, glass, swipe), a screen reader.
