import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Board } from '../board/Board';
import { Setup, type SetupLinks } from '../board/setup/Setup';
import { ConsoleHost } from '../facilitator/ConsoleHost';
import { facilitatorHash, playerHash } from '../net/links';
import { World } from '../world/World';
import { ShaderWarmup } from '../world/ShaderWarmup';
import { newPlayerToken, type Colour, type Refusal, type RoomId } from '../net/protocol';
import { joinRoom, useRoomView, type Identity, type RoomClient } from '../net/room';
import { LIMITS } from '../retro/rules';
import type { Initials } from '../retro/types';
import type { Boot, BootSession } from './boot';
import { roomHost } from './config';
import { ControlsHint } from './ControlsHint';
import { ExploreOverlay } from './ExploreOverlay';
import { admittedColour, useFavicon } from './favicon';
import { HoverPreview } from './hud/HoverPreview';
import { forgetFacToken, forgetIdentity, loadIdentity, saveIdentity } from './identity';
import { JoinScreen } from './JoinScreen';
import { StationPrompt } from './StationPrompt';
import { WhirlpoolPrompt } from './WhirlpoolPrompt';
import { useClientStore } from './clientStore';
import { RetroProvider } from './store';
import { useInputMode } from './useInputMode';

type Stage =
  | {
      readonly kind: 'join';
      readonly name: string;
      readonly initials: Initials | null;
      readonly free: readonly Colour[] | null; readonly error: string | null }
  | { readonly kind: 'playing'; readonly room: RoomClient; readonly identity: Identity }
  | { readonly kind: 'closed' }
  /** Swam into the whirlpool: the socket is closed and the room has seen this player leave. */
  | { readonly kind: 'dived'; readonly identity: Identity };

const FRESH: Stage = { kind: 'join', name: '', initials: null, free: null, error: null };

export function App({ session }: { session: BootSession }) {
  const [state, setState] = useState(session.current);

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
  }, []);

  if (state.kind !== 'ready') {
    return <JoinScreen roomLink={null} facilitatorLink={null} name="" initials={null} free={null} error={state.kind === 'failed' ? state.message : null} />;
  }
  return <Room boot={state} />;
}

function Room({ boot }: { boot: Extract<Boot, { kind: 'ready' }> }) {
  const { roomId, facToken, facilitatorLink } = boot;
  const [stage, setStage] = useState<Stage>(FRESH);
  // A token minted here is reused after a colour-taken refusal, so one browser stays one player.
  const token = useRef(loadIdentity(roomId)?.token ?? newPlayerToken());
  const autoJoined = useRef(false);
  const page = `${location.origin}${location.pathname}${location.search}`;
  const links: SetupLinks = { player: page + playerHash(roomId), facilitator: facToken ? page + facilitatorHash(roomId, facToken) : null };
  // Setup opens once, on the load that created the room; Edit setup reopens it later.
  const setupOffered = useRef(false);
  const playing = stage.kind === 'playing';
  useEffect(() => {
    if (!playing || setupOffered.current || facilitatorLink === null) return;
    setupOffered.current = true;
    useClientStore.getState().setSetupOpen(true);
  }, [playing]);

  const play = (identity: Identity) => {
    saveIdentity(roomId, identity);
    const room = joinRoom({ host: roomHost()!, roomId, identity, facToken, onClaimRejected: () => forgetFacToken(roomId) });
    setStage({ kind: 'playing', room, identity });
  };

  useEffect(() => {
    if (autoJoined.current) return;
    autoJoined.current = true;
    const stored = loadIdentity(roomId);
    if (stored) play(stored);
  }, []);

  const room = stage.kind === 'playing' ? stage.room : null;
  useEffect(() => () => room?.close(), [room]);

  const onRefused = (refusal: Refusal, identity: Identity) => {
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
        forgetIdentity(roomId);
        forgetFacToken(roomId);
        setStage({ kind: 'closed' });
        return;
      case 'removed':
      case 'replaced':
        // Final, and shown over the island: the stored identity stays, so a removed player cannot rejoin by refreshing.
        return;
    }
  };

  // Leaving the playing stage closes the socket (the effect above), which is the leave the
  // room sees. A script may only close a tab it opened, so this usually leaves the tab up.
  const dived = stage.kind === 'dived';
  useEffect(() => {
    if (dived) window.close();
  }, [dived]);

  switch (stage.kind) {
    case 'closed':
      return <ClosedScreen />;
    case 'dived': {
      const { identity } = stage;
      return <DivedScreen onRejoin={() => play(identity)} />;
    }
    case 'join':
      return (
        <JoinScreen
          roomLink={location.href}
          facilitatorLink={facilitatorLink}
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
}

function ClosedScreen() {
  return (
    <main className="join">
      <section className="closed" data-closed-screen>
        <h1>This retro has been closed</h1>
        <p>Everything in the room has been deleted. Ask the facilitator for a new link.</p>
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
  onRefused: (refusal: Refusal, identity: Identity) => void;
  onDive: () => void;
}) {
  const fade = useRef<HTMLDivElement>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  // The canvas only exists after joining, so the join screen's name field is never seen as a typing field.
  useInputMode(canvas);
  const { status, refusal, you, players, spawn, retro, claimRejected } = useRoomView(room);

  useEffect(() => {
    if (refusal) onRefused(refusal, identity);
  }, [refusal]);

  useFavicon(admittedColour(you, players, refusal));

  const badge = <RoomStatusBadge status={status} refusal={refusal} claimRejected={claimRejected} />;
  // The world waits for the welcome, so the body stands at the current stop from its first frame.
  if (!spawn) return badge;
  // A returning token keeps the colour the room first admitted, which may differ from this tab's choice.
  const colour = (you && players.get(you)?.colour) ?? identity.colour;
  const name = (you && players.get(you)?.name) ?? identity.name;

  return (
    <>
      <Canvas
        camera={{ near: 0.15, far: 800 }}
        shadows="percentage"
        flat
        frameloop={warm ? 'always' : 'never'}
        onCreated={({ gl }) => {
          gl.domElement.tabIndex = 0;
          setCanvas(gl.domElement);
        }}
      >
        <World fade={fade} room={room} colour={colour} name={name} spawn={spawn} onDive={onDive} />
        {!warm && <ShaderWarmup onReady={onWarm} />}
      </Canvas>
      <ControlsHint />
      <ExploreOverlay />
      <HoverPreview room={room} />
      <div
        ref={fade}
        data-fade
        style={{ position: 'fixed', inset: 0, background: '#000', opacity: 0, pointerEvents: 'none' }}
      />
      {retro && (
        <RetroProvider room={retro}>
          <StationPrompt />
          <WhirlpoolPrompt />
          <Board canvas={canvas} />
          <Setup links={links} />
          <ConsoleHost roomId={roomId} />
        </RetroProvider>
      )}
      {badge}
    </>
  );
}

function statusCopy(status: string, refusal: Refusal | null): string | null {
  switch (refusal?.reason) {
    case 'removed':
      return 'You were removed from this room.';
    case 'replaced':
      return 'This room is open in another tab.';
    case undefined:
      break;
    default:
      return null;
  }
  if (status === 'connecting') return 'Connecting to the room...';
  if (status === 'closed') return 'Disconnected from the room';
  return null;
}

function RoomStatusBadge({ status, refusal, claimRejected }: { status: string; refusal: Refusal | null; claimRejected: boolean }) {
  const copy = statusCopy(status, refusal) ?? (claimRejected ? 'That facilitator link is not valid for this room.' : null);
  if (copy === null) return null;
  return (
    <p className="room-status" role="status" data-room-status>
      {copy}
    </p>
  );
}
