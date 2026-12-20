<img src="public/favicon.svg" width="96" alt="Retro Island logo, a red house-head">

# 🏝️ Retro Island

**A team retrospective you walk through together on a little 3D island.**

Everyone joins from a link and turns up as a chibi with a house for a head. The agenda is the trail itself: you start at a campfire on the beach and finish on the summit an hour later.

### 👉 [Play it: retro-island.vercel.app](https://retro-island.vercel.app)

No accounts and nothing to install. Open the link, send your team the room link it gives you, and the retro has started.

![The whole island from above, with the trail running from the campfire on the beach to the summit](docs/screenshots/island.jpg)

**Jump to:** [The trail](#-the-trail) · [Facilitator guide](#-facilitator-guide) · [Controls](#-controls) · [Why it works](#-why-it-works-as-a-retro) · [How it was built](#-i-didnt-write-a-single-line-of-this) · [Developers](#-for-developers)

---

## 🥾 The trail

Six stops, one for each phase. The sky moves from dawn at the campfire to golden hour at the summit as the hour runs down, so the light works as a timer too.

| | Stop | Phase | ⏱️ | What happens |
|---|---|---|---|---|
| 🔥 | **Campfire** | Set the context | 5 min | Everyone throws a coloured mood log on the fire. The fire shows how the group feels, never how one person feels. |
| 🪧 | **Signposts** | Review previous actions | 5 min | There's one signpost for each action from last time. Knock it down if it's done, carry it forward, or re-carve it with a new scope. |
| 🗿 | **Monoliths** | Gather reflections | 10 min | Write cards for *went well*, *could be improved* and *questions*. They drop as face-down blocks. |
| 🧱 | **Stacking ground** | Cluster and clarify | 10 min | Group cards into themes. Each theme becomes a tower, so the tallest towers are the biggest themes. |
| ⛰️ | **Ridge** | Vote and discuss | 20 min | Put pebbles on the towers you want to talk about. The top themes get a brazier that burns down their timebox while you talk. |
| 🚩 | **Summit** | Agree actions | 10 min | Plant one flag for each action, then spin to pick who facilitates next time. |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/campfire.jpg" alt="The campfire on the beach, ringed by log seats"><br><b>🔥 Campfire.</b> Set the context and log how you're feeling.</td>
    <td width="50%"><img src="docs/screenshots/signposts.jpg" alt="Wooden signposts on the trail, one knocked over"><br><b>🪧 Signposts.</b> Last retro's actions, one post each. The finished ones get knocked over.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/monoliths.jpg" alt="Green, coral and blue monoliths with face-down card blocks at their feet"><br><b>🗿 Monoliths.</b> Cards land face down until the facilitator reveals them.</td>
    <td><img src="docs/screenshots/stacking-ground.jpg" alt="Card blocks stacked into towers on the stacking ground"><br><b>🧱 Stacking ground.</b> Each theme is a tower built from its cards.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/ridge.jpg" alt="The ridge with theme towers and a burning brazier"><br><b>⛰️ Ridge.</b> Pebble votes, then a brazier that burns down each topic's timebox.</td>
    <td><img src="docs/screenshots/summit.jpg" alt="Action flags planted on the summit, the crystal projecting a card and the printed notes hanging beside the peak"><br><b>🚩 Summit.</b> Action flags, and the notes printed out for everyone to read.</td>
  </tr>
</table>

![Looking up the trail from the meadow toward the summit](docs/screenshots/trail.jpg)

### 📋 Prefer a flat board? Press Tab

Press **Tab** anywhere and the island folds into a flat board showing the same live state. It's there for slow laptops, for accessibility and for anyone who joins late. Some people will run the whole retro from the board, and that's fine: it was designed for that.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/board-gather.jpg" alt="The gather board with three columns of cards"><br>Write cards in three columns. Yours stay private until the reveal.</td>
    <td width="50%"><img src="docs/screenshots/board-cluster.jpg" alt="The cluster board with cards grouped into named themes"><br>Drag cards into themes, or quietly ask a card's author to clarify it.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/board-vote.jpg" alt="Vote results ranked by pebbles, with the current topic's countdown"><br>The ranking once voting closes, with a countdown for each topic.</td>
    <td><img src="docs/screenshots/board-notes.jpg" alt="The finished retro's notes with the command bar and its Download notes button underneath"><br>The finished notes, with the command bar and its download button underneath.</td>
  </tr>
</table>

---

## 🧭 Facilitator guide

Whoever creates the room is the facilitator. You get a setup screen first, then a **command bar** along the bottom of the screen that nobody else sees. It works on the island and on the board, and a second-screen console is there if you want it.

### ⚠️ Three things to know first

> 1. **Save your facilitator link.** It's the only way back to the controls from another browser. The join screen shows it when you create the room, and after that only the same browser can show it again, under **Edit setup**, **Invite the team**. Anyone who opens it can run the retro, so keep it private.
> 2. **Nothing is kept for you.** Closing the room deletes everything, the notes included, and a room expires after a day anyway. Download the notes before you press **Close room…**.
> 3. **Some buttons can't be undone:** closing the mood check, revealing cards, closing voting, revealing authors, removing a player, finishing the retro and closing the room. Each one says so in the app before you commit.

### ✅ Before the retro (3 minutes)

1. Open [retro-island.vercel.app](https://retro-island.vercel.app). It creates a room for you.
2. On the join screen, press **Copy facilitator link** and save it somewhere private. Press **Copy link** and post it in your team's chat.
3. Join. **Set up your retro** opens over the island, in four steps. Every step is optional:
   - **Purpose and icebreaker:** one sentence on why you're meeting, and a light opening question (**Shuffle** suggests one).
   - **Last retro's actions:** paste one per line as `action | owner | due`. Owner and due are optional, and the tool's own export and notes table paste as they are.

     ```
     Write the runbook | A. Person | 2099-01-31
     Pair on the flaky test | B. Person
     ```

     Each line becomes a signpost on the trail. This list can change only before the gather phase.
   - **Agenda and timings:** pick a 45, 60 or 90 minute preset, and set the vote rules: pebbles each, most on one theme, topics on the agenda, minutes per topic. The rules lock at the first pebble.
   - **Invite the team:** the player link, and your facilitator link again.
4. Press **Open the island**. **Edit setup** in the drawer brings the screen back later.

![Setup step 3, Agenda and timings, with the 45 minute preset chosen and the four vote rules](docs/screenshots/facilitator-setup.jpg)

### 🎛️ The command bar

![The command bar along the bottom of the island, with the More drawer open in Set the context](docs/screenshots/facilitator-bar.jpg)

Left to right: the phase name, the timer (**Start**, **Pause** or **Resume**, and **+1**), a room count, the phase's one main button, **Next →**, and **More ▴**. When a main button can't be undone, a line under it says so.

Timers never move the phase on. When everything in a phase is done, a toast offers **Go to** the next phase. Press **Next →** early and the bar asks first, naming what isn't done: **Move on anyway** or **Stay**.

**More ▴** opens a drawer. The left side, **What to do now**, has the line to read out and a live checklist. The right side, **Room**, has your tools:

| Button | Use it to |
|---|---|
| **Back to** *previous phase* | Return to the stop before. The phase's timer starts again. |
| **People** | **Hand over facilitator** to someone, or **Remove…** a player. |
| **Set timer** | Set the phase length, 1 to 120 minutes. |
| **Gather everyone** | Blow the horn and bring everyone to the current stop. People wander off. |
| **Edit setup** | Reopen the setup screen. |
| **Extras** | Turn grabbing on or off, so people can't pick up and throw cards and each other. |
| **Reveal authors…** | Put initials and colours on every revealed card. Available after the first reveal. Only do this if the whole team agrees. |
| **Close room…** | End the session and delete everything. Do this last. |
| **Open console** | Open the second-screen console (below). |

### 🗺️ Phase by phase

| Phase | Main button | What to do | Tip |
|---|---|---|---|
| 🔥 **Set the context** | **Close mood check** | Read out the purpose, run the icebreaker, then close the mood check once everyone has thrown a log on the fire. | The fire shows the group's mood, never an individual's. |
| 🪧 **Review previous actions** | none | Walk the team along the posts. They mark each one done, carry it forward or re-scope it. | With nothing pasted at setup, this stop has nothing to review. |
| 🗿 **Gather reflections** | **Reveal cards** | Give people quiet writing time, then reveal. | A reveal needs 3 cards from 2 people so nobody can be identified. With fewer, it offers **Reveal anyway**. |
| 🧱 **Cluster and clarify** | none | Let the team drag cards into themes. | Late cards get **Reveal waiting cards** in the drawer. |
| ⛰️ **Vote and discuss** | **Close voting**, then **Start topic: *name***, **End this topic** | Everyone spends their pebbles (3 by default; `E` on a tower drops one, `Q` takes it back). Close voting, then run the topics in agenda order. | Nobody sees the tally until you close voting. On a tie, **Pick a tied topic** and choose in the drawer. |
| 🚩 **Agree actions** | **Spin for next facilitator**, then **Finish retro** where **Next →** was | Get the team to plant a flag for each action, then spin. **Finish retro** asks for an optional notes header. | It stays blocked while a draft flag lacks an outcome, an owner or a date. **Copy export** in the drawer gives you text to paste. |
| 📜 **Finished** | **Download notes** (Markdown) | Download the notes, then **Close room…**. | **Download report** (an offline HTML page) and **Copy notes** are in the drawer. The notes also print at the summit. |

### 🖥️ The second-screen console

**Open console** in the drawer opens a second tab to drag onto another screen. It shows the agenda with planned start times and whether you're running over or under, the run sheet with bigger buttons (and a **+5** the bar doesn't have), who is here, and a short activity feed.

![The console in Gather reflections with cards revealed, showing the agenda, run sheet, room list and activity feed](docs/screenshots/facilitator-console.jpg)

- **Keep the island tab open.** The console runs through it. The bar shrinks to a pill meanwhile and comes back when the console closes.
- **Same browser only.** It doesn't work from another device.
- **Keep it to yourself.** It shows your controls and room totals, so share the island tab on a call and keep the console on your own screen.

### 💡 Good habits

- **Advance the phase, then gather.** People stay on the old stop until they notice the phase changed. **Gather everyone** gets them all there at once.
- **Use the crystal.** Anyone can put a revealed card on the crystal by the ridge, and it's projected huge in the sky so the whole team is reading the same thing.
- **Turn grabbing off at the ridge.** Throwing teammates is great at the campfire and not much help during the discussion.
- **Leave by the whirlpool.** At the summit, a whirlpool opens beside the peak. Swimming into it is a fun way to end the call.

---

## 🎮 Controls

Click the island to take the mouse; `Esc` gives it back.

| Key | Action |
|---|---|
| `W` `A` `S` `D` or arrows | Walk |
| `Shift` | Run |
| `Space` | Jump (tap it repeatedly to wriggle free when someone's carrying you) |
| Mouse / wheel | Look around / zoom the orbit camera |
| `V` | Switch between the orbit camera and first person |
| `E` | Open the board at the stop you're standing on. While voting is open, drop a pebble on the theme you're aiming at |
| `Q` | While voting is open, take a pebble back |
| `Tab` / `Esc` | Open / close the board |
| `G` | Pick up a card or a teammate, put it down, or place a card on the crystal |
| Click | Throw what you're holding |

### 🎈 Because it's a game

- **🏠 House-head characters.** Windows for eyes, a door for a mouth and a chimney on top, in your own colour with your initials.
- **🔮 The crystal.** Put a revealed card on it and it's projected into the sky.
- **🤾 Grab and throw.** Pick up cards, or your teammates, stack them into towers and throw them. Because of course you can. (Only while the facilitator has grabbing on.)
- **🌊 The open sea.** Once the retro reaches the summit, horizon islands appear and a whirlpool opens beside the peak.

<p align="center"><img src="art/house-head/preview/close.png" alt="The house-head character" width="420"></p>

---

## 🤝 Why it works as a retro

The game is the fun part. It holds up as a real retro because of a few rules that never bend:

- **The agenda is a place.** Each phase has its own stop, so you can tell where the meeting is at by where everyone is standing.
- **Cards stay anonymous, properly.** The room server decides what each person can see, so a card can't be traced back to its author through an ID, its position or its timing.
- **Votes stay hidden until they count.** Nobody sees a tally until voting closes, so nobody just piles onto whatever's already winning.
- **Nobody gets left behind.** Everything on the island can also be done from the board.
- **You walk away with something.** An action needs an outcome, exactly one owner and a date before its flag can be planted.

---

## 🤖 I didn't write a single line of this

This whole project was built with agent-driven development, and I haven't read a single line of its code. That includes the React, the three.js scene, the room server and the tests. I worked the way a product owner and designer would: I wrote down what I wanted, made the design calls, picked the look and reviewed what came back by playing it. Claude Code did all of the engineering.

- **Tickets, not code.** `tickets.md` is the backlog, with acceptance criteria and gates. Each ticket has a prompt in `prompts/` that runs [pstack](https://github.com/michael-denyer/pstack-claude)'s feature playbook, extended by `.agents/playbooks/retro-ticket.md`.
- **Decisions written down once.** `docs/open-decisions.md` holds every call I made, so the agents don't reopen them every session.
- **Proof instead of code review.** The `verify` skill (`.claude/skills/verify/`) drives the real game in a headless browser, plays as several people at once and saves screenshots plus every WebSocket frame as evidence. Every screenshot in this README came from it.
- **Timings to keep the scope honest.** Each ticket logs its start, pauses and finish in `docs/build-log/`, and `node scripts/timings.mjs` compares estimates with actuals.

**By mid-November 2026:** about six weeks · 466 commits · 77 merged PRs · 39 tickets done · and across the 37 tickets that logged it, the agents stopped to ask me something just 16 times.

---

## 🛠️ For developers

<details>
<summary><b>How it's built</b></summary>

- **Client:** React 19, react-three-fiber and three.js, built with Vite and deployed as a static site on Vercel. The island is built from CC0 kits under a single toon shader with ink outlines.
- **Room server:** a Cloudflare Worker with one Durable Object per room (`partyserver`), or the same rooms under Node in one container. It holds the retro state and decides what each player can see.
- **Retro logic:** a pure TypeScript reducer with named events, shared by the browser and the server. The island and the board are two views of the same state.
- **Tests:** Vitest over the reducer, the room policy and the client stores, a contract test that holds the Worker and Node hosts to the same behaviour, plus a Playwright harness (`.claude/skills/verify/`) that drives the real app in headless Chromium.

</details>

<details>
<summary><b>Run it locally</b></summary>

npm install
    npm run dev:all    # Vite and the room server together; prints both URLs
    npm run dev        # Vite alone; the join screen reports the room server as not configured
    npm run build      # static output in dist/
    npm run build:embed # one script for another site's page, in dist-embed/
    npm run preview    # serve the build locally
    npm test           # Vitest, once
    npm run test:contract  # the room host contract against the Node host and the Worker
    npm run typecheck  # tsc over src/, vite.config.ts and server/

Requires Node 22.12 or newer.

`npm run dev:all` runs `wrangler dev` (local Durable Objects, state in `.wrangler/state`) and Vite with `VITE_ROOM_HOST` pointed at it. Both ports come from a hash of the working directory, so parallel worktrees usually get different ones; if two collide, set `VITE_PORT` and `ROOM_PORT`. Open the app URL it prints: it mints a room and puts it in the hash, `/#/r/<roomId>`. Open the same URL in a second browser to join that room. Ctrl-C stops both servers. `ROOM_HOST_KIND=node npm run dev:all` runs the Node room server instead of the Worker, with its rooms in `.wrangler/node-rooms`.

</details>

<details>
<summary><b>Room server (Cloudflare or Node)</b></summary>

`server/` is a Cloudflare Worker (`wrangler.jsonc`, worker `retro-island-room`) with one `partyserver` Durable Object, `RetroRoom`, per room ID. `server/core.ts` holds all room policy as a pure class tested under Vitest; `server/index.ts` is the Worker adapter: it moves frames between sockets and that class, and gives it storage, alarms and the tick. The wire messages live in `src/net/protocol.ts`, shared by the browser and the Worker.

The Worker deploys from `.github/workflows/worker.yml` on a push to `main` that matches the workflow's path filters (the files the Worker bundles, its configuration and dependencies, and the workflow itself), once typecheck and tests pass, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. Such a merge deploys, and a deploy restarts every live room. The site reads the room host from `VITE_ROOM_HOST` at build time, so set it in the Vercel project's environment to the Worker's host (for example `retro-island-room.<account>.workers.dev`).

**Host the rooms anywhere**

The same rooms run under Node as one container, for teams that cannot use Cloudflare. `server/node/` is a second thin adapter over `server/core.ts`, and `server/contract.test.ts` holds both to the same behaviour.

    docker build -f Dockerfile.room -t retro-room .
    docker run -p 8787:8787 -e ALLOWED_ORIGINS=https://retro.example.com retro-room

Or without Docker: `ALLOWED_ORIGINS=http://localhost:5173 npm run room:node`. Either way the server is one file, `dist-room/room.cjs` from `npm run build:room`, which ends with the licences of the packages bundled in it.

| Variable | Meaning |
|---|---|
| `ALLOWED_ORIGINS` | Required. The sites whose pages may open rooms here, comma-separated, or `*` for any |
| `ROOM_STORE` | `memory` (the default: a restart loses every room) or `file:<dir>`, one file per room, for a mounted volume |
| `ROOM_TTL_MS` | How long a room lives from its creation. 24 hours by default |
| `CLIENT_DIR` | A folder holding the embed build (`npm run build:embed`). The server then serves it at `/client/`, with CORS headers for the allowed origins, so a page that embeds the game always loads the client its rooms were built with |
| `PORT`, `HOST` | Where to listen. Port 8787 on every interface by default |

To serve the game from the container too, mount the build:

    npm run build:embed
    docker run -p 8787:8787 -e ALLOWED_ORIGINS=https://retro.example.com -v "$PWD/dist-embed:/client:ro" -e CLIENT_DIR=/client retro-room

Run one instance: a room lives in one process. `GET /health` answers `{"ok":true,"occupiedRooms":n}`, so a deploy script can wait until nobody is mid-retro. Put it behind TLS, then build the site with `VITE_ROOM_HOST` set to its host name.

</details>

<details>
<summary><b>Deploy to Vercel</b></summary>

The project is a static Vite build, so Vercel needs no custom setup.

1. Create an empty GitHub repository and push this one to it.
2. In Vercel, choose Add New, Project, and import the repository.
3. Accept the detected settings (framework Vite, build `npm run build`, output `dist`). They are also pinned in `vercel.json`.
4. Git deployments are off (`git.deploymentEnabled` in `vercel.json`), so pushes and pull requests build nothing. Deploy by hand from a checkout of the commit you want: `npx vercel deploy` for a preview URL, `npx vercel deploy --prod` for production. `.vercelignore` is an allowlist, so only the files the build needs are uploaded, never local or untracked files elsewhere in the tree.

Player names, colours, positions and card text pass through the room server, which keeps a room for a day by default (`ROOM_TTL_MS`). Decision D1 in `docs/open-decisions.md` records the data rules Release 1 ran under; check them against your own organisation's rules before a real retro runs on a public deployment.

</details>

<details>
<summary><b>Embed it in another site</b></summary>

`npm run build:embed` writes `dist-embed/`: one script, one stylesheet, `models/`, `stops/` (the facilitator console's island pictures) and `THIRD-PARTY-LICENSES.txt`. Keep that file with the script: it holds the licences of the packages bundled in it. Serve the folder from your site, link the stylesheet, and mount the game into an element that fills the viewport:

```html
<link rel="stylesheet" href="/retro/retro-island.css" />
<div id="retro" style="height: 100vh"></div>
<script type="module">
  import { mountRetroIsland } from '/retro/retro-island.js';
  const retro = mountRetroIsland(document.getElementById('retro'), {
    roomHost: 'rooms.example.com', // host name only, no scheme
    // assetBase: where models/ and stops/ are served from, if not beside the script
  });
  // later: retro.unmount();
</script>
```

`examples/embed/index.html` is a working host page. What a host needs to know:

- If the room server restricts origins, allow the origin of your page.
- The game owns the URL fragment while it is mounted (`#/r/<roomId>`, and the facilitator's secret link), so a site that routes by fragment will fight it. The room link stays in the address bar after `unmount()`; clear it yourself if the next mount should open a new room.
- A facilitator link carries its secret in the fragment until the game has read it. If your page runs analytics or error reporting that records the page address, strip the fragment from what it sends, or the secret goes with it.
- Mount as soon as the page loads when the fragment starts with `#/r/`, so that secret is not left in the address bar.
- The game takes the whole viewport, not only your element: its controls are fixed to the window, and its stylesheet has page-wide names such as `.btn` and `--ink`. Give it a page of its own, and disable or remove the stylesheet after `unmount()`, as the example does.
- Another change to the fragment reloads the page, and leaving through the whirlpool calls `window.close()`, which only closes a tab that a script opened.
- One game at a time per page. A second mount throws until the first is unmounted.
- It takes pointer lock and the keyboard while the player is in the world.

</details>

<details>
<summary><b>Layout</b></summary>

index.html             page shell, mounts src/app/main.tsx
    src/embed.tsx          the public entry: mounts the app into any element (examples/embed/ is a host page)
    src/app/               React root (App.tsx, main.tsx) and the join screen
    src/net/               wire protocol, room client (the only partysocket importer), snapshot interpolation
    src/world/             react-three-fiber scene: the island, its stations, the characters, the camera, the toys you can grab and throw
    src/board/             the flat board, the same retro state as the island
    src/facilitator/       the facilitator's command bar and console
    server/                room server: Worker entry and RetroRoom Durable Object (index.ts), Node host (node/), pure room policy (core.ts)
    scripts/dev-all.mjs    starts Vite and wrangler dev together
    src/retro/             pure TypeScript retro reducer (T02); a test fails if anything here imports React or three
    .claude/skills/verify/ Playwright harness that drives the app and saves screenshot evidence
    reference/             the single-player prototype the rebuild started from; not built or type-checked
    docs/design.md         the design plan
    docs/open-decisions.md settled decisions
    tickets.md             backlog with gates and blocking edges

</details>

---

## 📄 Licence

The code is MIT, see [`LICENSE`](LICENSE). The 3D kits, fonts and other assets keep their own licences, listed in [`art/LICENSES.md`](art/LICENSES.md).
