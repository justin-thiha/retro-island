// The typed room client and the only module that imports partysocket.
// Two read paths by frequency: the roster (who is here, connection status, the
// retro Room once it exists) as a store for useSyncExternalStore, and poses
// through sampleRemote() from useFrame, never through React state. Pose writes
// go through sendPose(), called every frame: the client throttles to 10 Hz and
// skips unchanged poses itself. Retro writes go through RoomView.retro.

import { useSyncExternalStore } from 'react';
import PartySocket from 'partysocket';
import { SnapshotBuffer, type MutablePose } from './interpolate';
import {
  encode,
  encodeCreateRequest,
  encodeEvent,
  newEventId,
  newFacToken,
  parseServerMessage,
  roomIdOf,
  type Colour,
  type EventId,
  type FacToken,
  type Player,
  type PlayerToken,
  type Point,
  type Pose,
  type Refusal,
  type RoomId,
} from './protocol';
import { ToyStore } from './toys';
import { RemoteRoom, type Request, type Room, type RoomError, type SendResult } from './retroRoom';
import type { PlayerView } from '../retro/project';
import type { Initials, PlayerEvent, PlayerId } from '../retro/types';
import type { Vec3 } from '../world/vec3';

/** The kebab-case name of the RetroRoom Durable Object binding, as partyserver routes it. */
export const PARTY = 'retro-room';
export const SEND_INTERVAL_MS = 100;
// The server may drop a pos that arrives inside its 90 ms gap after network jitter. If that was the
// last pose before standing still, nothing else would correct it, so an unchanged pose is resent this often.
export const RESEND_IDLE_MS = 1000;
const MOVE_EPSILON = 0.01;
const TURN_EPSILON = 0.01;

/** `refused` is final: the client stops reconnecting, and RoomView.refusal says why. */
export type RoomStatus = 'connecting' | 'open' | 'closed' | 'refused';

/** Immutable: a new object on every roster or status change, the same object otherwise. */
export interface RoomView {
  readonly status: RoomStatus;
  /** Non-null exactly when status is `refused`. */
  readonly refusal: Refusal | null;
  readonly you: PlayerId | null;
  /** Where to stand, from the latest welcome: a new object on every join, so a reconnect can move the body. */
  readonly spawn: Point | null;
  readonly players: ReadonlyMap<PlayerId, Player>;
  /** Null until the first view; then the same Room for this client's lifetime, across reconnects. */
  readonly retro: Room | null;
  /** The server refused this client's facilitator link. The token is dropped and never sent again. */
  readonly claimRejected: boolean;
}

export interface RoomClient {
  subscribe(onChange: () => void): () => void;
  getView(): RoomView;
  sendPose(pose: Pose, localNow: number): void;
  sampleRemote(id: PlayerId, localNow: number, out: MutablePose): boolean;
  /** The pose last passed to sendPose, before throttling: where this client draws its own body. */
  localPose(): Pose | null;
  /** Gather: the server says where to put the local body. */
  onTeleport(listener: (x: number, z: number) => void): () => void;
  /** T41: an impulse for this client's own body (a throw, a set-down or a wriggle hop). */
  onLaunch(listener: (v: Vec3) => void): () => void;
  /** Whether this player may be grabbed right now. Sent on change and on every socket open. */
  setBusy(busy: boolean): void;
  close(): void;
}

/** Who this browser is in one room. Kept in localStorage so a refresh comes back as the same character. */
export interface Identity {
  readonly token: PlayerToken;
  readonly name: string;
  readonly initials: Initials;
  readonly colour: Colour;
}

export interface JoinOptions {
  readonly host: string;
  readonly roomId: RoomId;
  readonly identity: Identity;
  /** The facilitator link's secret, claimed after join on every socket open. */
  readonly facToken: FacToken | null;
  /** Called once if the server refuses the token, so the caller can forget it. */
  readonly onClaimRejected?: () => void;
}

/** Dev-only hook for the verify harness, the remote twin of window.__player. Read-only except sendRaw. */
export interface RoomDevHook {
  you(): PlayerId | null;
  /** Interpolated positions right now, the numbers the canvas draws. */
  remotes(): { id: PlayerId; name: string; position: [number, number, number]; ry: number; moving: boolean }[];
  /** Roster events with performance.now() timestamps, oldest first. */
  events(): { type: 'joined' | 'left'; id: PlayerId; at: number }[];
  /** The one write: puts a hand-built frame on the socket, so the harness can play a hostile client. */
  sendRaw(frame: string): boolean;
  /** Starts a log of every sendPose call, with the app's own clock and what it did with the pose. */
  startPoseLog(): void;
  /** Stops the log and returns it, oldest first. */
  stopPoseLog(): PoseAttempt[];
}

/** One sendPose call as the dev hook logs it: sent, or the reason it was not. */
export interface PoseAttempt {
  at: number;
  outcome: 'sent' | 'throttle' | 'unchanged' | 'closed' | 'no-you';
}

/** Dev-only retro hook for the verify harness, which has no phase panels to click yet. */
export interface RetroDevHook {
  view(): PlayerView | null;
  dispatch(event: PlayerEvent): Promise<RoomError | null>;
}

declare global {
  interface Window {
    __room?: RoomDevHook;
    __retro?: RetroDevHook;
  }
}

function changed(a: Pose, b: Pose): boolean {
  return (
    Math.abs(a.x - b.x) > MOVE_EPSILON ||
    Math.abs(a.y - b.y) > MOVE_EPSILON ||
    Math.abs(a.z - b.z) > MOVE_EPSILON ||
    Math.abs(a.ry - b.ry) > TURN_EPSILON ||
    a.moving !== b.moving
  );
}

export type CreateResult =
  | { readonly ok: true; readonly roomId: RoomId; readonly facToken: FacToken }
  | { readonly ok: false; readonly reason: 'unreachable' | 'refused' };

/**
 * Mints a facilitator token and creates its room on the server. Resolves only
 * once the server has stored the room, so a link is never shown for a room
 * that does not exist. Only an empty address creates; opening a link never does.
 */
export async function createRoom(host: string): Promise<CreateResult> {
  const facToken = newFacToken();
  const roomId = await roomIdOf(facToken);
  try {
    const res = await PartySocket.fetch({ host, party: PARTY, room: roomId }, { method: 'POST', body: encodeCreateRequest(facToken) });
    return res.status === 201 || res.status === 200 ? { ok: true, roomId, facToken } : { ok: false, reason: 'refused' };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}

/**
 * Opens the socket and joins. Every socket open, the first and each partysocket
 * reconnect, sends join with the same token; the server maps it to the same
 * player, and welcome replaces the roster wholesale, so a reconnect converges
 * without special cases.
 */
export function joinRoom({ host, roomId, identity, facToken: token, onClaimRejected }: JoinOptions): RoomClient {
  const socket = new PartySocket({ host, party: PARTY, room: roomId });
  const buffer = new SnapshotBuffer();
  const listeners = new Set<() => void>();
  const events: { type: 'joined' | 'left'; id: PlayerId; at: number }[] = [];
  const teleportListeners = new Set<(x: number, z: number) => void>();
  const launchListeners = new Set<(v: Vec3) => void>();
  let busy = true;
  let view: RoomView = {
    status: 'connecting',
    refusal: null,
    you: null,
    spawn: null,
    players: new Map(),
    retro: null,
    claimRejected: false,
  };
  let facToken = token;
  let claimId: EventId | null = null;
  let lastSent: Pose | null = null;
  let lastSentAt = -Infinity;
  let poseLog: PoseAttempt[] | null = null;
  const poseOutcome = (pose: Pose, localNow: number): PoseAttempt['outcome'] => {
    // Only while OPEN: partysocket would queue the pose and flush it on the next socket ahead of join.
    if (socket.readyState !== WebSocket.OPEN) return 'closed';
    if (view.you === null) return 'no-you';
    if (localNow - lastSentAt < SEND_INTERVAL_MS) return 'throttle';
    if (lastSent && !changed(lastSent, pose) && localNow - lastSentAt < RESEND_IDLE_MS) return 'unchanged';
    return 'sent';
  };
  let remote: RemoteRoom | null = null;
  let local: Pose | null = null;
  const toys = new ToyStore();

  // Only while OPEN: partysocket would otherwise queue the event and replay it on
  // the next socket, where it would apply as a different player (until T08).
  const sendRequest = (req: Request): SendResult => {
    if (socket.readyState !== WebSocket.OPEN) return 'offline';
    const frame = req.type === 'event' ? encodeEvent(req.id, req.event) : encode(req);
    if (frame === null) return 'too-large';
    socket.send(frame);
    return 'sent';
  };

  const update = (next: Partial<RoomView>) => {
    view = { ...view, ...next };
    for (const l of listeners) l();
  };

  socket.addEventListener('open', () => {
    lastSent = null;
    socket.send(encode({ type: 'join', ...identity }));
    socket.send(encode({ type: 'busy', busy }));
    if (facToken) {
      claimId = newEventId();
      socket.send(encode({ type: 'claim', id: claimId, facToken }));
    }
    update({ status: 'open' });
  });
  socket.addEventListener('close', () => {
    remote?.drop();
    update({ status: view.refusal ? 'refused' : socket.shouldReconnect ? 'connecting' : 'closed' });
  });
  socket.addEventListener('message', (e: MessageEvent) => {
    const msg = parseServerMessage(e.data);
    if (!msg) return;
    switch (msg.type) {
      case 'welcome':
        buffer.clear();
        update({ you: msg.you, spawn: msg.spawn, players: new Map(msg.players.map((p) => [p.id, p])) });
        return;
      case 'joined': {
        events.push({ type: 'joined', id: msg.player.id, at: performance.now() });
        const players = new Map(view.players);
        players.set(msg.player.id, msg.player);
        update({ players });
        return;
      }
      case 'snapshot':
        buffer.push(msg.t, performance.now(), msg.players.filter((p) => p.id !== view.you));
        return;
      case 'left': {
        events.push({ type: 'left', id: msg.id, at: performance.now() });
        buffer.forget(msg.id);
        const players = new Map(view.players);
        players.delete(msg.id);
        update({ players });
        return;
      }
      case 'refused': {
        const { type: _, ...refusal } = msg;
        update({ status: 'refused', refusal });
        socket.close();
        return;
      }
      case 'view':
        if (remote) remote.receive(msg);
        else {
          remote = new RemoteRoom(sendRequest, msg.view, toys);
          update({ retro: remote });
        }
        return;
      case 'ack':
      case 'reject':
        if (msg.id === claimId) {
          claimId = null;
          if (msg.type === 'reject') {
            facToken = null;
            onClaimRejected?.();
            update({ claimRejected: true });
          }
          return;
        }
        remote?.receive(msg);
        return;
      case 'nudge':
        remote?.receive(msg);
        return;
      case 'toys':
        toys.receive(msg, performance.now());
        return;
      case 'teleport':
        for (const l of teleportListeners) l(msg.x, msg.z);
        return;
      case 'launch':
        if (msg.player === view.you) for (const l of launchListeners) l(msg.v);
        return;
    }
  });

  const client: RoomClient = {
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getView: () => view,
    sendPose(pose, localNow) {
      local = pose;
      const outcome = poseOutcome(pose, localNow);
      poseLog?.push({ at: localNow, outcome });
      if (outcome !== 'sent') return;
      socket.send(encode({ type: 'pos', ...pose }));
      lastSent = { ...pose };
      lastSentAt = localNow;
    },
    sampleRemote: (id, localNow, out) => buffer.sample(id, localNow, out),
    localPose: () => local,
    onTeleport(listener) {
      teleportListeners.add(listener);
      return () => teleportListeners.delete(listener);
    },
    onLaunch(listener) {
      launchListeners.add(listener);
      return () => launchListeners.delete(listener);
    },
    setBusy(next) {
      if (next === busy) return;
      busy = next;
      if (socket.readyState === WebSocket.OPEN) socket.send(encode({ type: 'busy', busy }));
    },
    close() {
      socket.close();
      listeners.clear();
      teleportListeners.clear();
      launchListeners.clear();
      if (import.meta.env.DEV && window.__room === hook) delete window.__room;
      if (import.meta.env.DEV && window.__retro === retroHook) delete window.__retro;
    },
  };

  const hook: RoomDevHook = {
    you: () => view.you,
    remotes: () => {
      const now = performance.now();
      return [...view.players.values()].flatMap((p) => {
        const pose: MutablePose = { x: 0, y: 0, z: 0, ry: 0, moving: false };
        if (p.id === view.you || !buffer.sample(p.id, now, pose)) return [];
        return [{ id: p.id, name: p.name, position: [pose.x, pose.y, pose.z], ry: pose.ry, moving: pose.moving }];
      });
    },
    events: () => events.map((e) => ({ ...e })),
    sendRaw: (frame) => {
      if (socket.readyState !== WebSocket.OPEN) return false;
      socket.send(frame);
      return true;
    },
    startPoseLog: () => {
      poseLog = [];
    },
    stopPoseLog: () => {
      const log = poseLog ?? [];
      poseLog = null;
      return log;
    },
  };
  const retroHook: RetroDevHook = {
    view: () => remote?.view() ?? null,
    dispatch: (event) => remote?.dispatch(event) ?? Promise.resolve({ code: 'offline' }),
  };
  if (import.meta.env.DEV) {
    window.__room = hook;
    window.__retro = retroHook;
  }

  return client;
}

/** React subscription to the roster. Re-renders on join, leave and status only. */
export function useRoomView(room: RoomClient): RoomView {
  return useSyncExternalStore(room.subscribe, room.getView);
}
