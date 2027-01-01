# Host your own copy

This guide gets your team its own Retro Island. You host two parts:

- **The site** is a folder of static files. Any static host can serve it.
- **The room server** holds each live retro and passes updates between players. It runs on Cloudflare, or as one container on any host.

You need the site's address, the room server's address, and one build setting, `VITE_ROOM_HOST`, that tells the site where the room server is.

- [Choose a setup](#choose-a-setup)
- [Get the code and try it locally](#get-the-code-and-try-it-locally)
- [Option A: Cloudflare and Vercel](#option-a-cloudflare-and-vercel)
- [Option B: a container on your own host](#option-b-a-container-on-your-own-host)
- [Check that it works](#check-that-it-works)
- [Update your copy](#update-your-copy)
- [Settings](#settings)
- [Free plan limits](#free-plan-limits)
- [Embed the game in another site](#embed-the-game-in-another-site)

## Choose a setup

| | Cloudflare and Vercel | Your own host |
|---|---|---|
| Room server | A Cloudflare Worker with one Durable Object for each room | One container, or Node 22.12 or newer |
| Site | Vercel | Any static host that serves HTTPS |
| Pick it when | You want no servers to look after | Your organisation needs the data on its own infrastructure |
| Watch for | The plan limits, and Vercel's free plan being for non-commercial use | You provide HTTPS, and you run exactly one instance |

You can mix them. The site and the room server only meet through `VITE_ROOM_HOST`.

Before a real retro, read [data handling](data-handling.md) and check it against your organisation's rules.

## Get the code and try it locally

You need Git and Node 22.12 or newer. Clone this repository, then run these commands in its folder. All the commands in this guide are for a macOS or Linux shell. On Windows, use WSL or Git Bash.

```
npm install
npm run dev:all
```

The second command starts the site and a local room server together and prints both addresses. Open the app address to create a room. Open the link it gives you in another browser to join as a second player. Press **Ctrl+C** to stop. This needs no account with any provider.

## Option A: Cloudflare and Vercel

You need a Cloudflare account and a Vercel account.

### 1. Deploy the room server

The Worker's settings are in `wrangler.jsonc`. Check that the code bundles, which needs no account:

```
npx wrangler deploy --dry-run
```

Then sign in and deploy:

```
npx wrangler login
npx wrangler deploy
```

If your Cloudflare account is new, Wrangler may ask you to choose a `workers.dev` subdomain. It then prints the Worker's address, in the form `https://retro-island-room.<your-subdomain>.workers.dev`. Keep the host name, which is the part after `https://`.

The Worker accepts rooms from any site. It has no list of allowed origins, so anyone who knows its address can create rooms on it, and those rooms count towards your plan's limits. Use the container if you need to restrict which sites can use your server.

### 2. Deploy the site

Link the folder to a new Vercel project, set the room server's host name, and deploy:

```
npx vercel link
npx vercel env add VITE_ROOM_HOST production
npx vercel deploy --prod
```

The second command asks for a value. Enter the host name from step 1 with no `https://` and no slash. The build reads this setting, so deploy again whenever you change it.

The build settings are already in `vercel.json`. That file turns off automatic deployments from Git, so pushing a commit doesn't change your site. Run the last command again when you want to release.

### 3. Deploy the room server from GitHub, if you want to

`.github/workflows/worker.yml` deploys the Worker when a commit on `main` changes a file it uses. To use it, push the code to a GitHub repository of your own and turn on Actions there. In Cloudflare, create an API token that can edit Workers and copy your account ID. Add them to the repository as the Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Without them the workflow runs the tests and skips the deployment. A deployment restarts every live room, so avoid merging during a retro.

## Option B: a container on your own host

You need Docker, a host that can run one container, and a way to serve HTTPS in front of it.

### 1. Build and run the room server

In these commands, replace `https://retro.example.com` with your site's origin. That is `https://` and the host name, with a port if it has one. Leave out any folder and the last slash, even if the site is in a folder.

```
docker build -f Dockerfile.room -t retro-room .
docker run -d --restart unless-stopped --name retro-room -p 8787:8787 -e ALLOWED_ORIGINS=https://retro.example.com retro-room
```

Check that it answers:

```
curl http://localhost:8787/health
```

You get `{"ok":true,"occupiedRooms":0}`. The second value is the number of rooms with someone in them.

If your HTTPS proxy runs on the same machine, use `-p 127.0.0.1:8787:8787` so that nobody can go around it.

This server keeps rooms in memory, so a restart ends every retro. That is often enough for a team that runs one retro at a time.

### 2. Keep rooms through a restart, if you want to

Store the rooms on a volume. The container doesn't run as root, so give its user, `room`, the volume first. If you skip that command, the app says "The room server refused to create a room."

```
docker volume create retro-rooms
docker run --rm --user root --entrypoint chown -v retro-rooms:/rooms retro-room room /rooms
docker rm -f retro-room
docker run -d --restart unless-stopped --name retro-room -p 8787:8787 -e ALLOWED_ORIGINS=https://retro.example.com -e ROOM_STORE=file:/rooms -v retro-rooms:/rooms retro-room
```

The third command removes the container from step 1, which ends any retro on it. Each room is a plain JSON file on that volume. [Data handling](data-handling.md) says what is in it.

### 3. Put HTTPS in front

Put the container behind a reverse proxy or a load balancer that:

- serves HTTPS on a host name, such as `rooms.example.com`
- passes WebSocket connections through
- sends every path to the container
- sends all traffic to one instance, because a room lives in one process

### 4. Build and serve the site

Set the room server's host name with no `https://`, then build. Use a DNS name and not a private IP address such as `10.0.0.5`. The game connects to private addresses without encryption, and an HTTPS page blocks that.

```
VITE_ROOM_HOST=rooms.example.com npm run build
```

Copy the contents of `dist/` to any static host. If you serve it from a folder instead of the root of a domain, the address must end in a slash. Serve it over HTTPS. A browser only lets the game create a room on an HTTPS page or on `localhost`, so a plain `http://` address on your network fails.

The site can be installed as an app, which also needs HTTPS. Its service worker, `sw.js`, keeps the site's files in each visitor's browser and looks for a new version on each visit. Two things to get right on your host:

- **Don't let `sw.js` be cached for long.** Send `Cache-Control: no-cache` with `sw.js` and `manifest.webmanifest`, or people may keep an old version. On Vercel, `vercel.json` already does this.
- **Copy the whole of `dist/` each time.** The worker checks that the page and its main files belong together, and keeps the old version until they do. It does not check the 3D world's files: if its code, its styles or a model is missing, people see "The island could not load" and keep the board.

An install covers only the folder it is served from, so two copies in different folders of one site don't affect each other.

### Without Docker

The same server runs under Node:

```
ALLOWED_ORIGINS=https://retro.example.com npm run room:node
```

This builds one file, `dist-room/room.cjs`, and starts it. You can copy that file to another machine with Node 22.12 or newer and run it there with `ALLOWED_ORIGINS=https://retro.example.com node room.cjs`. The file ends with the licences of the packages inside it, so keep it whole. Use a process manager to keep it running.

## Check that it works

1. Open your site. It shows the join screen with a facilitator link.
2. Join, then open the player link in a different browser and join as a second person.
3. Check that each of you sees the other.
4. In the first browser, open **More ▴** and select **Close room…**. Both browsers say "This retro has been closed".

If any step fails, [troubleshooting](troubleshooting.md) lists the messages and their causes. Do this check from the network your team uses, because some company networks block WebSockets.

## Update your copy

Update when nobody is in a retro. On your own host, `/health` tells you whether anyone is.

1. Run `git pull`, then `npm install`.
2. Update the room server. On Cloudflare, run `npx wrangler deploy`. For a container, run the `docker build` command again, then `docker rm -f retro-room`, then the `docker run` command you used before. Under Node, stop the server and run `npm run room:node` again with the same settings.
3. Update the site. On Vercel, run `npx vercel deploy --prod`. Elsewhere, build it again with `VITE_ROOM_HOST` and copy `dist/` to your host.

If you [embed the game](#embed-the-game-in-another-site), run `npm run build:embed` too. If your site serves those files, copy `dist-embed/` to it again in step 3. If the container serves them, build before step 2, because the container reads them when it starts.

Either order works. A newer site can use an older room server, and the reverse. We recommend the **room server first**, because a new site may offer a feature that an old server refuses. Going the other way, people with an old page open may be asked to reload, and that only helps once the new site is up.

People who have visited before see the old version first. Outside a retro, the page then says "A new version is ready" with a **Reload** button. During a retro nothing changes until they leave it.

If you deploy during a retro, [troubleshooting](troubleshooting.md#someone-deployed-a-new-version-during-the-retro) says what your team sees.

## Settings

The site has one setting, which it reads when you build it:

| Setting | Meaning |
|---|---|
| `VITE_ROOM_HOST` | The room server's host name, with a port if it needs one. Leave out `https://`. |

The Worker has one setting, under `vars` in `wrangler.jsonc`:

| Setting | Meaning |
|---|---|
| `ROOM_TTL_MS` | How long a room lasts after it is created, in milliseconds. The default is `86400000`, which is 24 hours. |

The container and the Node server read these from the environment:

| Setting | Meaning |
|---|---|
| `ALLOWED_ORIGINS` | Required. The addresses of the sites that may use this server, separated by commas, or `*` for any site. The server doesn't start without it. |
| `ROOM_STORE` | `memory`, which is the default and loses every room on a restart, or `file:` and a folder, such as `file:/rooms`. |
| `ROOM_TTL_MS` | How long a room lasts after it is created, in milliseconds. The default is 24 hours. |
| `CLIENT_DIR` | A folder holding the [embed build](#embed-the-game-in-another-site), which the server then serves at `/client/`. |
| `PORT` | The port to listen on. The default is 8787. |
| `HOST` | The network interface to listen on. The default is all of them. |

## Free plan limits

These are quoted from each provider's own page, read on 30 December 2026. They change, so check the page before you rely on one.

| Provider and plan | Limit | Source |
|---|---|---|
| Cloudflare Workers Free | 100,000 requests a day | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Cloudflare Durable Objects, Workers Free | 100,000 requests a day. Incoming WebSocket messages count at a ratio of 20 to 1. | [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Cloudflare Durable Objects, Workers Free | 13,000 GB-s of duration a day | [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Cloudflare Durable Objects, Workers Free | 5 million rows read a day, 100,000 rows written a day, 5 GB stored in total | [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Vercel Hobby | Each month: first 100 GB of Fast Data Transfer, first 1,000,000 CDN Requests | [Vercel Hobby plan](https://vercel.com/docs/plans/hobby) |

What these mean for a team:

- **Duration.** Cloudflare bills a Durable Object as 128 MB of memory, and a room stays active while anyone is in it. An occupied room uses about 460 GB-s an hour, so the daily allowance covers about 28 hours of occupied rooms.
- **Requests.** Each player who is walking sends up to 10 messages a second. Sixteen people walking without a pause would use the daily allowance in about 3.5 hours. People reading or writing cards send far fewer.
- **These two are estimates.** We worked them out from the code and the pricing page, and didn't measure them. Cloudflare's daily limits reset at 00:00 UTC.
- **Vercel's Hobby plan isn't for company use.** [Vercel's terms](https://vercel.com/legal/terms) say: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." For a team at work, use a paid plan or another static host.

## Embed the game in another site

You can run the game inside a page you already have. Build it:

```
npm run build:embed
```

This writes `dist-embed/`, which holds a script, a stylesheet, the folders `models/` and `stops/`, and `THIRD-PARTY-LICENSES.txt`. Keep that licence file with the script. Serve the folder from your site as `/retro/`, then add the game to an element that fills the window:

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

[`examples/embed/index.html`](../examples/embed/index.html) is a working page. To try it, serve `dist-embed/` as `/retro/` on the same site and open the page with `?room=` and your room server's host name on the end.

The container can also serve the build, so the page always loads the version its rooms were built with. Remove the running container with `docker rm -f retro-room`, then start it with two more options. Keep your `ROOM_STORE` and volume options if you use them.

```
docker run -d --restart unless-stopped --name retro-room -p 8787:8787 -e ALLOWED_ORIGINS=https://retro.example.com -v "$PWD/dist-embed:/client:ro" -e CLIENT_DIR=/client retro-room
```

The files are then at `https://rooms.example.com/client/`. Use that in place of `/retro/` in the page above. The server lets the origins in `ALLOWED_ORIGINS` load them.

What your page needs to know:

- **The embed can't be installed.** It has no service worker and no manifest, so it adds neither to your site.
- **Allow your page's origin.** If the room server restricts origins, add the address of your page to `ALLOWED_ORIGINS`.
- **Leave the URL fragment to the game.** The game keeps the room link there, as `#/r/<roomId>`. A site that uses the fragment for its own pages will conflict with it. The link stays after `unmount()`, so clear it if the next mount should create a new room. Any other change to the fragment reloads the page.
- **Keep the facilitator link out of your logs.** That link carries a secret in the fragment until the game has read it. If your page reports addresses to analytics or error tracking, remove the fragment first. Mount the game as soon as the page loads when the fragment starts with `#/r/`.
- **Give the game its own page.** Its controls are fixed to the window, and its stylesheet has page-wide names such as `.btn` and `--ink`. Disable or remove the stylesheet after `unmount()`, as the example does.
- **Mount one game at a time.** A second mount throws an error until you unmount the first.
- **Expect it to take the mouse and keyboard** while someone is on the island.
- **The whirlpool closes the tab only if a script opened it.** Leaving through the whirlpool calls `window.close()`.
- **Board only still downloads the 3D world here.** The embed build is one script. Board only saves the models and the drawing.
