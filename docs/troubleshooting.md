# Troubleshooting

Find the message or the symptom, then follow the steps under it. Sections marked "for whoever hosts your copy" need access to the servers.

- [The page says no room server is configured](#the-page-says-no-room-server-is-configured)
- [The room server can't be reached or refuses to create a room](#the-room-server-cant-be-reached-or-refuses-to-create-a-room)
- [You join, but it never connects](#you-join-but-it-never-connects)
- [This room is open in another tab](#this-room-is-open-in-another-tab)
- [You lost the facilitator link](#you-lost-the-facilitator-link)
- [The island is slow or doesn't load](#the-island-is-slow-or-doesnt-load)
- [Someone deployed a new version during the retro](#someone-deployed-a-new-version-during-the-retro)
- [Other messages](#other-messages)

## The page says no room server is configured

**Message:** "No room server is configured for this page."

*For whoever hosts your copy.* The site was built without `VITE_ROOM_HOST`. Set it to the room server's host name, with no `https://`, then build and deploy the site again. [Host your own copy](self-host.md#settings) has the details. Locally, `npm run dev` on its own shows this message, and `npm run dev:all` starts both parts.

## The room server can't be reached or refuses to create a room

**Message:** "The room server could not be reached. Reload to try again."

First reload, and check that your own connection works. If the message stays, whoever hosts your copy should check these in order:

1. The room server is running. For a container, open `https://` and its host name with `/health` on the end.
2. `VITE_ROOM_HOST` is the host name alone. If you changed it, deploy the site again.
3. `ALLOWED_ORIGINS` includes the site's address exactly, with `https://`, no folder and no slash at the end. A server that doesn't allow the site shows this same message. This applies to the container and the Node server, not to Cloudflare.
4. On Cloudflare's free plan, you haven't used up the [daily limits](self-host.md#free-plan-limits).

**Message:** the page stays on "Creating your room..."

The site is on a plain `http://` address. Browsers let the game create a room only on an HTTPS page or on `localhost`. Serve the site over HTTPS.

**Message:** "The room server refused to create a room."

The server answered but couldn't save the room. On a container with `ROOM_STORE=file:`, its user usually can't write to the volume. Run the [`chown` command](self-host.md#2-keep-rooms-through-a-restart-if-you-want-to), and look at the container's log for the exact error.

## You join, but it never connects

**Message:** the page stays on "Connecting to the room..." or "Waiting for the room server..." after you select **Join**.

If nobody can connect from any network, the room server itself is the likely cause. Whoever hosts your copy should follow [the checks above](#the-room-server-cant-be-reached-or-refuses-to-create-a-room).

If only some people can't connect, look at their network. The game needs a WebSocket, which is a connection that stays open. Some company networks, proxies and VPNs block those while letting ordinary pages through. That is why the join screen works and the retro doesn't.

1. Try another network, such as a phone's hotspot. If it works there, your usual network is the cause.
2. Turn off your VPN or any browser extension that filters traffic, and reload.
3. Ask your network team to allow secure WebSockets (`wss://`, port 443) to your room server's host name. Whoever hosts your copy can tell you the name.

Board mode uses the same connection, so it doesn't get around this. If you host the room server behind your own proxy, check that the proxy passes WebSockets through.

## This room is open in another tab

**Message:** "This room is open in another tab."

You can be in a room from one tab at a time in each browser, and the newest tab wins. Go to the other tab, or reload this one to take over here.

**Message:** "Your facilitator link was opened in another browser, so this tab has stopped. Reload to take over here again."

Someone opened the facilitator link in a different browser. If that wasn't you, reload to take the controls back, and remember that whoever has the link can do it again.

## You lost the facilitator link

If your tab is still open, open **More ▴** and select **Facilitator link** to copy it. If you closed the tab, open the player link in the same browser and join, and the controls come back. From another browser or computer, there is no way back without the link. The facilitator guide covers [each case](facilitator-guide.md#if-you-lose-it).

## The island is slow or doesn't load

1. Close other tabs and apps that use the graphics card, such as video calls with background effects.
2. Press **Tab** to open the board, select **⚙**, and set **Graphics** to **Low, for a slower computer**.
3. If it is still slow, choose **Board only, no 3D island**. You can do the whole retro there, and nobody else is affected.

If the page says "The island could not load. Reload to try again, or carry on with the board.", do either. Your cards are safe in both cases. Turning on hardware acceleration in your browser's settings can also help, because without it the island is drawn by the processor.

## Someone deployed a new version during the retro

Players don't need to do anything unless a message asks them to.

- **A new room server.** Everyone disconnects for a moment and reconnects by themselves, as the same player. The room returns to the current stop, and anything being carried is dropped. On Cloudflare, and on a container with `ROOM_STORE=file:`, everything already in the retro is kept. On a container that keeps rooms in memory, the retro is gone and everyone sees "This retro has been closed".
- **A new site.** Pages that are already open keep working. If the island can't load, select **Reload** in the message. Outside a retro, the page says "A new version is ready" with a **Reload** button.
- **"A new version of Retro Island is out."** Your page is too old for the room server. Select **Reload**. If the message comes back, the new site isn't up yet, so ask whoever hosts your copy to deploy it.
- **A new button that does nothing or is refused.** The site is newer than the room server. The rest of the retro works. Whoever hosts your copy should deploy the room server.

To avoid all of this, [deploy when nobody is in a retro](self-host.md#update-your-copy).

## Other messages

| Message | What it means |
|---|---|
| "You are offline" | Your device has no network. The page carries on by itself when the network returns. |
| "This retro has been closed" | The facilitator closed the room, it expired, or the link is wrong. The room can't be brought back. If you expected it to be open, check the link with your facilitator. |
| "This room is full. All 16 places are taken." | Sixteen different players have joined this room, and people who left keep their place. Anyone who already joined can come back in the same browser. A new person needs a new room. |
| "That colour was just taken. Pick another." | Someone chose the same colour before you joined. |
| "You were removed from this room." | The facilitator removed you, and this browser can't rejoin the room. |
| "That facilitator link is not valid for this room." | The link's secret belongs to another room, or was changed. Copy it again from where you saved it. |
| You see "Your facilitator link", but you only meant to join | The link you opened was cut short, so the game made a new room. Close the tab, then copy the whole link and open it again. |
| "You dived into the whirlpool. Your session has ended." | You left through the whirlpool at the summit. Select **Rejoin the retro** to come back. |
| "Reload to rejoin." | Your page and the room server got out of step. Reload, and you come back as the same player. |
