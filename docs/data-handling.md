# Data handling

This page says what Retro Island stores, where, for how long, and who can read it. Use it to check the game against your organisation's rules before a real retro.

In short: a retro lives in one room on the room server. The room is deleted when the facilitator closes it, or 24 hours after it was created. After that the game keeps no copy, but [your host's backups or recovery tools might](#how-long-it-is-kept). What lasts is the notes that people download. The game has no accounts and no analytics.

## What passes through the room server

| Data | Stored with the room? | Who sees it |
|---|---|---|
| Your name, initials and colour | Yes | Everyone in the room |
| Card text | Yes | Only you until the reveal, then everyone |
| Who wrote each card | Yes | Nobody through the game, unless the facilitator uses **Reveal authors** |
| Moods, health check scores, confidence and rating | Yes | You see your own. Everyone sees totals after each one closes, if three or more people answered. |
| Votes (pebbles) | Yes | You see your own. Everyone sees totals after voting closes. |
| Themes, topic notes, actions and their owners | Yes | Everyone in the room |
| The purpose, the icebreaker and last retro's actions | Yes | Everyone in the room |
| Raised hands, the room's settings and the notes header | Yes | Everyone in the room |
| Reactions on the island | No, never kept | Everyone in the room, with who sent them |
| Reactions on the board | No, only totals in memory | Everyone sees the totals, updated every few seconds, and not who sent them |
| Where your character stands | No, only in memory | Everyone in the room |

The room server also sees the network address you connect from, like any web server. The game doesn't store it. The companies that host your site and your room server may keep their own access logs. The room server's logs can include the room's ID, which is enough to join the room while it is open.

The facilitator link and the token that identifies your browser are secrets. The server uses them to work out which room and which player you are, and doesn't store them.

## What is never sent before the reveal

Before the facilitator reveals the cards, the server sends other people's browsers no card text and no names. They get a count of other people's cards in each column, updated every 30 seconds and at each reveal. The facilitator gets the same, not more. In a room of two, that count can only be the other person's.

After the reveal, the cards arrive in shuffled order with no author. Before a mood check, health check, confidence vote or rating closes, others get only a count of the people who have answered, which updates straight away. Before voting closes, they get a count of the people who have used all their pebbles.

This is enforced by the server, so opening the browser's developer tools doesn't show more.

## Who could still find out

The anonymity rules protect you from the other people in the retro. They don't protect you from everyone:

- **Whoever runs the room server.** The stored room holds everything, linked to names: cards nobody has revealed yet, who wrote each card, and each person's mood, scores, rating and votes. Someone with access to that storage can read it while the room exists, and afterwards from a backup or a recovery tool. The app never shows it to them. Keeping rooms in memory leaves no file to read, but whoever controls the server, or the HTTPS proxy in front of it, could still see what passes through.
- **Anyone with the player link.** There is no password. Whoever has the link can join and read everything revealed so far. Share it only with your team.
- **Anyone with your facilitator link, if you are the facilitator.** They may come back as you, and see your own cards, answers and votes.
- **Anyone who uses your browser.** Opening the room there brings them back as you.
- **Your teammates' judgement.** A card can give its writer away by what it says. Totals can too: if three people answer and all choose 1, everyone knows. Vote totals show however few people voted. A small team makes all of this easier.

If that matters for your team, host the room server somewhere you trust, and agree who has access to it.

## How long it is kept

A room is deleted when the first of these happens:

- The facilitator selects **Close room…**. The room server deletes everything in it straight away.
- The room expires, 24 hours after it was created. This happens even if people are still in it. Whoever hosts your copy can change the time with `ROOM_TTL_MS`.

Finishing the retro doesn't delete the room. Close it when you have the notes. Removing a player doesn't delete their cards or answers either. They go when the room does.

What deletion means depends on where the rooms are:

- **A container that keeps rooms in memory.** The room is gone, and it is also gone after any restart.
- **A container that keeps rooms in files.** The room's file is deleted. Until then it is a plain, unencrypted JSON file that the server's user and the machine's administrators can open. If the server is stopped when a room expires, the file stays until the server starts again. Your own backups of that volume may keep a copy.
- **Cloudflare.** The room's storage is deleted. Cloudflare also offers [point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) for this kind of storage, which can restore it "to any point in the past 30 days". Its page doesn't say whether that covers a room whose storage was deleted, so assume the account's owner may be able to recover one for up to 30 days. We read that page on 30 December 2026.

## What stays on your computer

Your browser remembers, for each room, your name, initials, colour and a token that brings you back as the same player. It also keeps your graphics and sound settings, and which controls you have used. The facilitator link is kept only until its tab closes. It keeps the app's own files too, such as its code, icons and 3D models, so that the game opens quickly. Those files never include cards, anything else from the room server, or the notes you download. On a shared computer, use a private window or clear the site data afterwards. Clearing the browser's site data removes all of it.

## Who keeps the notes

Nobody, unless someone downloads them. The facilitator can download the notes and a report, and everyone can copy the themes, actions and summary from the summit once the retro has finished.

Those files hold the purpose, the spread of moods, last retro's actions, the revealed cards, themes, vote totals, topic notes, actions with their owners, averages, and the next facilitator's name. They don't say who wrote a card. From then on they are your files, so store and share them under your own rules. Anything you paste into Miro follows Miro's rules.
