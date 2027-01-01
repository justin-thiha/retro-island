<img src="public/favicon.svg" width="96" alt="Retro Island logo, a red house-head">

# 🏝️ Retro Island

**A team retrospective you walk through together on a little 3D island.**

Everyone joins from a link and turns up as a chibi with a house for a head. The agenda is the trail itself: you start at a campfire on the beach and finish on the summit an hour later.

### 👉 [Play it: retro-island.vercel.app](https://retro-island.vercel.app)

No accounts and nothing to install, though you can [add it to your home screen](docs/player-guide.md#install-the-app-if-you-want-to). Open the link, send your team the room link it gives you, and the retro has started.

![The whole island from above, with the trail running from the campfire on the beach to the summit](docs/screenshots/island.jpg)

**Jump to:** [The trail](#-the-trail) · [Guides](#-guides) · [Because it's a game](#-because-its-a-game) · [Why it works](#-why-it-works-as-a-retro) · [How it was built](#-i-didnt-write-a-single-line-of-this) · [Developers](#-for-developers)

---

## 🥾 The trail

Six stops, one for each phase. The sky moves from dawn at the campfire to golden hour at the summit as the hour runs down, so the light works as a timer too.

| | Stop | Phase | ⏱️ | What happens |
|---|---|---|---|---|
| 🔥 | **Campfire** | Set the context | 5 min | Everyone throws a coloured mood log on the fire. The fire shows how the group feels, never how one person feels. An optional health check asks everyone to score a few statements about the team, and shows only the averages. |
| 🪧 | **Signposts** | Review previous actions | 5 min | There's one signpost for each action from last time. Knock it down if it's done, carry it forward, or re-carve it with a new scope. |
| 🗿 | **Monoliths** | Gather reflections | 10 min | Write cards for *went well*, *to improve* and *questions*, or for the columns of another format. They drop as face-down blocks. |
| 🧱 | **Stacking ground** | Cluster and clarify | 10 min | Group cards into themes. Each theme becomes a tower, so the tallest towers are the biggest themes. |
| ⛰️ | **Ridge** | Vote and discuss | 20 min | Put pebbles on the towers you want to talk about. The top themes get a brazier that burns down their timebox while you talk. |
| 🚩 | **Summit** | Agree actions | 10 min | Plant one flag for each action or experiment, light a lantern for each insight, say how sure you are of each, rate the retro on the stones, then spin to pick who facilitates next time. |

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
    <td width="50%"><img src="docs/screenshots/board-gather.jpg" alt="The gather board with three columns of cards"><br>Write cards in your format's columns. Yours stay private until the reveal.</td>
    <td width="50%"><img src="docs/screenshots/board-cluster.jpg" alt="The cluster board with cards grouped into named themes"><br>Drag cards into themes, or quietly ask a card's author to clarify it.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/board-vote.jpg" alt="Vote results ranked by pebbles, with the current topic's countdown"><br>The ranking once voting closes, with a countdown for each topic.</td>
    <td><img src="docs/screenshots/board-notes.jpg" alt="The finished retro's notes with the command bar and its Download notes button underneath"><br>The finished notes, with the command bar and its download button underneath.</td>
  </tr>
</table>

---

## 🧭 Guides

| Guide | Read it to |
|---|---|
| [Facilitator guide](docs/facilitator-guide.md) | Set up a retro, run each phase, keep your facilitator link and take the notes away |
| [Player guide](docs/player-guide.md) | Join, find the controls, pick your graphics and see who can read what you write |
| [Host your own copy](docs/self-host.md) | Run the site and the room server on Cloudflare and Vercel, or on your own host |
| [Troubleshooting](docs/troubleshooting.md) | Look up a message, a blocked connection, a lost link or a slow computer |
| [Data handling](docs/data-handling.md) | Check what is stored, for how long, and who can read it |

Whoever creates the room is the facilitator. Save your facilitator link when the join screen shows it, and download the notes before you close the room, because nothing else is kept.

---

## 🎈 Because it's a game

- **🏠 House-head characters.** Windows for eyes, a door for a mouth and a chimney on top, in your own colour with your initials.
- **🔮 The crystal.** Put a revealed card on it and it's projected into the sky.
- **🤾 Grab and throw.** Pick up cards, or your teammates, stack them into towers and throw them. Because of course you can. (Cards while the facilitator has **Grab and carry** on, teammates only once they switch **Throw players** on.)
- **🌊 The open sea.** Once the retro reaches the summit, horizon islands appear and a whirlpool opens beside the peak.

<p align="center"><img src="art/house-head/preview/close.png" alt="The house-head character" width="420"></p>

---

## 🤝 Why it works as a retro

The game is the fun part. It holds up as a real retro because of a few rules that never bend:

- **The agenda is a place.** Each phase has its own stop, so you can tell where the meeting is at by where everyone is standing.
- **Cards stay anonymous, properly.** The room server decides what each person can see, so a card can't be traced back to its author through an ID, its position or its timing.
- **Votes stay hidden until they count.** Nobody sees a tally until voting closes, so nobody just piles onto whatever's already winning.
- **Nobody gets left behind.** Everything on the island can also be done from the board.
- **You walk away with something.** Type an action, press Enter and its flag is planted; a draft waits on the summit with its flag furled. It can be an experiment instead, or an insight, which lights a lantern and needs no owner or date. Owner and due date are optional: they start as the team and next retro.

---

## 🤖 I didn't write a single line of this

This whole project was built with agent-driven development, and I haven't read a single line of its code. That includes the React, the three.js scene, the room server and the tests. I worked the way a product owner and designer would: I wrote down what I wanted, made the design calls, picked the look and reviewed what came back by playing it. Claude Code did all of the engineering.

- **Tickets, not code.** [`tickets.md`](tickets.md) is the backlog, with acceptance criteria and gates. Each ticket has a prompt in `prompts/` that runs [pstack](https://github.com/michael-denyer/pstack-claude)'s feature playbook, extended by `.agents/playbooks/retro-ticket.md`.
- **Decisions written down once.** [`docs/open-decisions.md`](docs/open-decisions.md) holds every call I made, so the agents don't reopen them every session.
- **Proof instead of code review.** The `verify` skill (`.claude/skills/verify/`) drives the real game in a headless browser, plays as several people at once and saves screenshots plus every WebSocket frame as evidence. Every screenshot in this README came from it.
- **Timings to keep the scope honest.** Each ticket logs its start, pauses and finish in `docs/build-log/`, and `node scripts/timings.mjs` compares estimates with actuals.

**By mid-November 2026:** about six weeks · 466 commits · 77 merged PRs · 39 tickets done · and across the 37 tickets that logged it, the agents stopped to ask me something just 16 times.

---

## 🛠️ For developers

<details>
<summary><b>How it's built</b></summary>

- **Client:** React 19, react-three-fiber, three.js and GSAP, built with Vite and deployed as a static site on Vercel. The island is built from CC0 kits under a single toon shader with ink outlines.
- **Room server:** a Cloudflare Worker with one Durable Object per room (`partyserver`), or the same rooms under Node in one container. It holds the retro state and decides what each player can see.
- **Retro logic:** a pure TypeScript reducer with named events, shared by the browser and the server. The island and the board are two views of the same state.
- **Tests:** Vitest over the reducer, the room policy and the client stores, a contract test that holds the Worker and Node hosts to the same behaviour, plus a Playwright harness (`.claude/skills/verify/`) that drives the real app in headless Chromium.

</details>

<details>
<summary><b>Run it locally</b></summary>

```
npm install
npm run dev:all    # Vite and the room server together; prints both URLs
npm run dev        # Vite alone; the join screen reports the room server as not configured
npm run build      # static output in dist/
npm run build:embed # one script for another site's page, in dist-embed/
npm run preview    # serve the build locally
npm test           # Vitest, once
npm run test:contract  # the room host contract against the Node host and the Worker
npm run typecheck  # tsc over src/, vite.config.ts and server/
```

Requires Node 22.12 or newer.

`npm run dev:all` runs `wrangler dev` (local Durable Objects, state in `.wrangler/state`) and Vite with `VITE_ROOM_HOST` pointed at it. Both ports come from a hash of the working directory, so parallel worktrees usually get different ones; if two collide, set `VITE_PORT` and `ROOM_PORT`. Open the app URL it prints: it mints a room and puts it in the hash, `/#/r/<roomId>`. Open the same URL in a second browser to join that room. Ctrl-C stops both servers. `ROOM_HOST_KIND=node npm run dev:all` runs the Node room server instead of the Worker, with its rooms in `.wrangler/node-rooms`.

</details>

<details>
<summary><b>Room server, deployment and embedding</b></summary>

`server/` is a Cloudflare Worker (`wrangler.jsonc`, worker `retro-island-room`) with one `partyserver` Durable Object, `RetroRoom`, per room ID. `server/core.ts` holds all room policy as a pure class tested under Vitest. `server/index.ts` is the Worker adapter: it moves frames between sockets and that class, and gives it storage, alarms and the tick. `server/node/` is a second thin adapter over the same class, and `server/contract.test.ts` holds both to the same behaviour. The wire messages live in `src/net/protocol.ts`, shared by the browser and the servers.

A push to `main` that changes a file the Worker bundles deploys it through `.github/workflows/worker.yml`, once typecheck and tests pass, and a deploy restarts every live room. The site is deployed by hand. `.vercelignore` is an allowlist, so only the files the build needs are uploaded.

[Host your own copy](docs/self-host.md) has the commands, every setting, and how to [embed the game in another site](docs/self-host.md#embed-the-game-in-another-site).

</details>

<details>
<summary><b>Layout</b></summary>

```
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
```

</details>

---

## 📄 Licence

The code is MIT, see [`LICENSE`](LICENSE). GSAP, which the built game includes, is under Webflow's no-charge [standard licence](https://gsap.com/standard-license). The 3D kits, fonts and other assets keep their own licences, listed in [`art/LICENSES.md`](art/LICENSES.md).
