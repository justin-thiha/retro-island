import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Board } from '../board/Board';
import { Setup, type SetupLinks } from '../board/setup/Setup';
import { ConsoleHost } from '../facilitator/ConsoleHost';
import { facilitatorHash, playerHash } from '../net/links';
import { useStandDown } from '../world/useStandDown';
import { newPlayerToken, PALETTE, type ClientRefusal, type Colour, type RoomCheck, type RoomId } from '../net/protocol';
import { checkRoom, joinRoom, useRoomView, type Identity, type RoomClient, type RoomStatus } from '../net/room';
import { LIMITS } from '../retro/rules';
import type { Initials } from '../retro/types';
import type { Boot, BootSession } from './boot';
import { roomHost } from './config';
import { FollowFacilitator } from './FollowFacilitator';
import { GrabHint } from './GrabHint';
import { admittedColour, useFavicon } from './favicon';
import { HelpPanel } from './HelpPanel';
import { forgetFacToken, forgetIdentity, loadIdentity, saveIdentity } from './identity';
import { BackOnBoard, IslandBoundary, IslandFailed, IslandLoading } from './IslandNotice';
import { JoinScreen } from './JoinScreen';
import { OfflineScreen } from './OfflineScreen';
import { ReactionWheel } from './ReactionWheel';
import { mayActivate, setInRoom } from './serviceWorker';
import { StationPrompt } from './StationPrompt';
import { WhirlpoolPrompt } from './WhirlpoolPrompt';
import { useClientStore } from './clientStore';
import { useBoardConfetti } from './useBoardConfetti';
import { usePhaseChanges } from './usePhaseChanges';
import { RetroProvider } from './store';
import { useInputMode } from './useInputMode';
import { ReloadButton, UpdateNotice } from './UpdateNotice';
import { useStings } from './useStings';

/** The only way into the 3D world, three and the models, so Board only never downloads them. */
const fetchIsland = async () => {
  try {
    const m = await import('../world/IslandView');
    m.preloadModels();
    return { default: m.IslandView, TouchControls: m.TouchControls };
  } catch {
    // Its stylesheet's failure included. Until a reload: the browser remembers a failed import and never asks again.
    return { default: IslandFailed, TouchControls: () => null };
  }
};
// One download for the early call and the lazy one: Vite makes only the first import wait for the stylesheet, so a second
// would draw the island without it.
let island: ReturnType<typeof fetchIsland> | undefined;
const loadIsland = () => (island ??= fetchIsland());
const IslandView = lazy(loadIsland);
// Beside the board, not inside IslandView, because it reads the board's own store.
const TouchControls = lazy(() => loadIsland().then((m) => ({ default: m.TouchControls })));

type Stage =
  /** Asking the room whether it is open, so nobody fills in the form for a closed one. */
  | { readonly kind: 'checking' }
  | {
      readonly kind: 'join';
      readonly name: string;
      readonly initials: Initials | null;
      readonly free: readonly Colour[] | null; readonly error: string | null }
  | { readonly kind: 'playing'; readonly room: RoomClient; readonly identity: Identity }
  | { readonly kind: 'closed' }
  /** This device has no network and the room did not answer. */
  | { readonly kind: 'offline' }
  /** Swam into the whirlpool: the socket is closed and the room has seen this player leave. */
  | { readonly kind: 'dived'; readonly identity: Identity };

const FRESH: Stage = { kind: 'join', name: '', initials: null, free: null, error: null };

export function App({ session }: { session: BootSession }) {
  const [state, setState] = useState(session.current);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener('hashchange', reload);
    return () => window.removeEventListener('hashchange', reload);
  }, []);

  useEffect(() => {
    let live = true;
    void session.created()?.then((b) => {
      if (live) setState(b);
    });
    return () => {
      live = false;
    };
  }, [attempt]);

  const retry = () => {
    session.retry();
    setState(session.current());
    setAttempt((n) => n + 1);
  };

  if (state.kind === 'ready') return <Room boot={state} />;
  return (
    <>
      <UpdateNotice />
      {state.kind === 'offline' ? (
        <OfflineScreen onRetry={retry} />
      ) : (
        <JoinScreen roomLink={null} facilitatorLink={null} name="" initials={null} free={null} error={state.kind === 'failed' ? state.message : null} />
      )}
    </>
  );
}

function Room({ boot }: { boot: Extract<Boot, { kind: 'ready' }> }) {
  const { roomId, facToken, facilitatorLink, created } = boot;
  // The tab that created the room knows it is open, and has a link to show at once.
  const arriving: Stage = facilitatorLink === null ? { kind: 'checking' } : FRESH;
  const [stage, setStage] = useState<Stage>(arriving);
  // A token minted here is reused after a colour-taken refusal, so one browser stays one player.
  const token = useRef(loadIdentity(roomId)?.token ?? newPlayerToken());
  const arrived = useRef(false);
  const mounted = useRef(false);
  const page = `${location.origin}${location.pathname}${location.search}`;
  const links: SetupLinks = { player: page + playerHash(roomId), facilitator: facToken ? page + facilitatorHash(roomId, facToken) : null };
  // Setup opens once, when the room's creator first joins; Edit setup reopens it later.
  const setupOffered = useRef(false);
  const playing = stage.kind === 'playing';
  useLayoutEffect(() => {
    setInRoom(playing);
    return () => setInRoom(false);
  }, [playing]);
  useEffect(() => {
    if (!playing || setupOffered.current || facilitatorLink === null) return;
    setupOffered.current = true;
    useClientStore.getState().setSetupOpen(true);
  }, [playing]);

  const play = (identity: Identity) => {
    saveIdentity(roomId, identity);
    useClientStore.getState().dispatchInput({ type: 'joined' });
    const room = joinRoom({ host: roomHost()!, roomId, identity, facToken, resume: !created, onClaimRejected: () => forgetFacToken(roomId) });
    setStage({ kind: 'playing', room, identity });
  };

  const arrive = async () => {
    if (arrived.current) return;
    arrived.current = true;
    const stored = loadIdentity(roomId);
    if (stored && navigator.onLine) return play(stored);
    // Asked even with no network, because a room server on this machine still answers.
    const check = await checkRoom(roomHost()!, roomId);
    if (!mounted.current) return;
    if (check === null && !navigator.onLine) {
      arrived.current = false;
      return setStage((s) => (s.kind === 'playing' ? s : { kind: 'offline' }));
    }
    if (stored && check?.open !== false) return play(stored);
    onChecked(check);
  };

  useEffect(() => {
    mounted.current = true;
    void arrive();
    return () => {
      mounted.current = false;
    };
  }, []);

  const retry = () => {
    if (arrived.current) return;
    setStage(arriving);
    void arrive();
  };

  const forgetRoom = () => {
    forgetIdentity(roomId);
    forgetFacToken(roomId);
    setStage({ kind: 'closed' });
  };

  const onChecked = (check: RoomCheck | null) => {
    if (check?.open === false) return forgetRoom();
    const free = PALETTE.filter((c) => !check?.taken.includes(c));
    setStage((s) => {
      if (s.kind === 'checking') return { ...FRESH, free: offer(free) };
      return s.kind === 'join' && s.error === null ? { ...s, free: offer(free) } : s;
    });
  };

  const room = stage.kind === 'playing' ? stage.room : null;
  useEffect(() => () => room?.close(), [room]);

  const onRefused = (refusal: ClientRefusal, identity: Identity) => {
    switch (refusal.reason) {
      case 'colour-taken':
        forgetIdentity(roomId);
        setStage({ kind: 'join', name: identity.name, initials: identity.initials, free: refusal.free, error: 'That colour was just taken. Pick another.' });
        return;
      case 'room-full':
        forgetIdentity(roomId);
        setStage({ kind: 'join', name: identity.name, initials: identity.initials, free: null, error: `This room is full. All ${LIMITS.players} places are taken.` });
        return;
      case 'room-closed':
        forgetRoom();
        return;
      case 'removed':
      case 'replaced':
      case 'reclaimed':
        // Final, and shown over the island: the stored identity stays, so a removed player cannot rejoin by refreshing.
        return;
      case 'outdated':
      case 'unrecognised':
        // Final until a reload, which comes back as the same character: the stored identity stays.
        return;
    }
  };

  // Leaving the playing stage closes the socket (the effect above), which is the leave the
  // room sees. A script may only close a tab it opened, so this usually leaves the tab up.
  const dived = stage.kind === 'dived';
  useEffect(() => {
    if (dived) window.close();
  }, [dived]);

  const screen = () => {
    switch (stage.kind) {
      case 'checking':
        return (
          <main className="join">
            <p role="status" data-room-check>
              Finding the room...
            </p>
          </main>
        );
      case 'closed':
        return <ClosedScreen />;
      case 'offline':
        return <OfflineScreen onRetry={retry} />;
      case 'dived': {
        const { identity } = stage;
        return <DivedScreen onRejoin={() => play(identity)} />;
      }
      case 'join':
        return (
          <JoinScreen
            roomLink={location.href}
            facilitatorLink={facilitatorLink}
            openedFacilitatorLink={facToken !== null && !created}
            name={stage.name}
            initials={stage.initials}
            free={stage.free}
            error={stage.error}
            onJoin={(name, initials, colour) => play({ token: token.current, name, initials, colour })}
          />
        );
      case 'playing':
        return (
          <Island
            roomId={roomId}
            room={stage.room}
            identity={stage.identity}
            links={links}
            onRefused={onRefused}
            onDive={() => setStage({ kind: 'dived', identity: stage.identity })}
          />
        );
    }
  };
  return (
    <>
      {mayActivate(playing ? 'room' : 'outside') && <UpdateNotice />}
      {screen()}
    </>
  );
}

/** With every colour held the room is full, but the link's own player can still come back: leave that to the room. */
const offer = (free: readonly Colour[]) => (free.length === 0 ? null : free);

function ClosedScreen() {
  return (
    <main className="join">
      <section className="closed" data-closed-screen>
        <h1>This retro has been closed</h1>
        <p>Everything in the room has been deleted.</p>
        <p>
          If you ran the retro, <a href={location.pathname + location.search}>start a new one</a> and share its link. If not, ask the
          facilitator for the new link.
        </p>
      </section>
    </main>
  );
}

function DivedScreen({ onRejoin }: { onRejoin: () => void }) {
  return (
    <main className="join">
      <section className="closed" data-dived-screen>
        <h1>You dived into the whirlpool.</h1>
        <p>Your session has ended.</p>
        <p className="hint">You can close this tab, or swim back up to the island as the same player.</p>
        <button type="button" data-rejoin onClick={onRejoin}>
          Rejoin the retro
        </button>
      </section>
    </main>
  );
}

function Island({
  roomId,
  room,
  identity,
  links,
  onRefused,
  onDive,
}: {
  roomId: RoomId;
  room: RoomClient;
  identity: Identity;
  links: SetupLinks;
  onRefused: (refusal: ClientRefusal, identity: Identity) => void;
  onDive: () => void;
}) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const recipe = useClientStore((s) => s.recipe);
  const hasIsland = recipe !== null;
  const touch = useClientStore((s) => s.touch);
  // Before the welcome, so the download and the room's answer do not wait for each other.
  useEffect(() => {
    if (hasIsland) void loadIsland();
  }, [hasIsland]);
  useInputMode(canvas);
  useStings(room);
  useBoardConfetti(room);
  usePhaseChanges(room);
  const { status, refusal, you, players, spawn, retro, claimRejected } = useRoomView(room);

  useEffect(() => {
    if (refusal) onRefused(refusal, identity);
  }, [refusal]);

  useFavicon(admittedColour(you, players, refusal));

  useEffect(() => useClientStore.getState().setPlayers(players.size), [players.size]);
  // By its canvas, not the choice: until the download is done nobody else listens for a gather.
  const stop = useStandDown(room, canvas !== null, spawn);

  // A refused link is not this browser's to show, even if the role is handed to it later.
  const heldLinks = claimRejected ? { ...links, facilitator: null } : links;

  const reload = reloadCopy(refusal);
  const notices = (
    <>
      <RoomStatusBadge status={status} refusal={refusal} claimRejected={claimRejected} />
      {reload && <ReloadOverlay copy={reload} />}
    </>
  );
  // The world waits for the welcome, so the body stands at the current stop from its first frame.
  if (!stop) return notices;
  // A returning token keeps the colour the room first admitted, which may differ from this tab's choice.
  const colour = (you && players.get(you)?.colour) ?? identity.colour;
  const name = (you && players.get(you)?.name) ?? identity.name;

  return (
    <>
      {recipe && (
        <IslandBoundary>
          <Suspense fallback={<IslandLoading />}>
            <IslandView recipe={recipe} onCanvas={setCanvas} room={room} colour={colour} name={name} spawn={stop} onDive={onDive} />
          </Suspense>
        </IslandBoundary>
      )}
      {/* A reclaimed tab draws no controls: its last view still says facilitator, and the room now runs elsewhere. */}
      {retro && refusal?.reason !== 'reclaimed' && (
        <RetroProvider room={retro}>
          <FollowFacilitator room={room} />
          {hasIsland && (
            <>
              <StationPrompt />
              <GrabHint />
              <WhirlpoolPrompt />
              <ReactionWheel room={room} />
              {touch && (
                <Suspense fallback={null}>
                  <TouchControls canvas={canvas} />
                </Suspense>
              )}
            </>
          )}
          <Board room={room} canvas={canvas} facilitatorLink={heldLinks.facilitator} />
          <HelpPanel canvas={canvas} />
          <Setup links={heldLinks} />
          <ConsoleHost roomId={roomId} />
        </RetroProvider>
      )}
      <BackOnBoard />
      {notices}
    </>
  );
}

/** A refusal a reload can fix: this page and the room server are out of step. */
function reloadCopy(refusal: ClientRefusal | null): string | null {
  switch (refusal?.reason) {
    case 'outdated':
      return 'A new version of Retro Island is out.';
    case 'unrecognised':
      return 'Reload to rejoin.';
    default:
      return null;
  }
}

function ReloadOverlay({ copy }: { copy: string }) {
  // The button needs the pointer, which the island may be holding.
  useEffect(() => document.exitPointerLock?.(), []);
  return (
    <div className="join reload-overlay" role="alertdialog" aria-modal="true" aria-labelledby="reload-copy" data-reload-overlay>
      <section className="closed">
        <h1 id="reload-copy">{copy}</h1>
        <ReloadButton place="outdated" autoFocus />
      </section>
    </div>
  );
}

function statusCopy(status: RoomStatus, refusal: ClientRefusal | null): string | null {
  switch (refusal?.reason) {
    case 'removed':
      return 'You were removed from this room.';
    case 'replaced':
      return 'This room is open in another tab.';
    case 'reclaimed':
      return 'Your facilitator link was opened in another browser, so this tab has stopped. Reload to take over here again.';
    case undefined:
      break;
    default:
      return null;
  }
  if (status === 'connecting') return 'Connecting to the room...';
  if (status === 'stalled') return 'Waiting for the room server...';
  if (status === 'closed') return 'Disconnected from the room';
  return null;
}

function RoomStatusBadge({ status, refusal, claimRejected }: { status: RoomStatus; refusal: ClientRefusal | null; claimRejected: boolean }) {
  const copy = statusCopy(status, refusal) ?? (claimRejected ? 'That facilitator link is not valid for this room.' : null);
  if (copy === null) return null;
  return (
    <p className="room-status" role="status" data-room-status>
      {copy}
    </p>
  );
}
