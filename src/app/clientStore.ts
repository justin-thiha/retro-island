import { create } from 'zustand';
import { sameAim, type Aim } from '../world/aimTarget';
import type { NotesStatement } from '../retro/notes';
import type { ActionId, Phase, Score } from '../retro/types';
import type { ToyKind } from '../toys/model';
import type { StationId } from '../world/stations/station';
import { loadUsed, resetHints, saveUsed, type Control } from './controls';
import { boardOpen, INITIAL_INPUT, nextInput, restingInput, type InputEvent, type InputState } from './inputMode';
import { firstStep, parseChoice, perfOverrides, recipe, startAs, type Choice, type Recipe, type Step } from './quality';
import { loadSettings, saveSettings, type Settings } from './settings';
import { setMuted } from './sound';

export type CameraMode = 'first' | 'orbit';
/** What the open board shows: the current phase's controls, or the crystal picker. */
export type BoardPanel = 'phase' | 'crystal';
/** T41: what the local body is doing in a player stack, for the controls hint. */
export type CarryRole = 'carried' | 'carrying' | null;

/** What G would pick up, or what the hands already hold (T120). Follows the player every frame, whatever hints have been used. */
export type GrabHint =
  | { readonly at: 'aim'; readonly kind: ToyKind }
  | { readonly at: 'aim'; readonly kind: 'player'; readonly name: string }
  | { readonly at: 'held'; readonly crystal: boolean };

const hintKey = (h: GrabHint | null): string => (h === null ? '' : h.at === 'held' ? `held ${h.crystal}` : h.kind === 'player' ? `player ${h.name}` : h.kind);

/** T78's second-screen console, as the command bar sees it. Null until this tab can open one. */
export interface FacilitatorConsole {
  /** While open, the command bar collapses to its pill (spec layouts.commandBar.pillRule). */
  readonly open: boolean;
  openConsole(): void;
  focusConsole(): void;
}

/** Where the player stands for a wrap-up read (T84): at an action's flag, or on a rating stone as this browser numbers it. */
export type WrapUpSpot = { readonly at: 'flag'; readonly action: ActionId } | { readonly at: 'stone'; readonly score: Score };

const sameSpot = (a: WrapUpSpot | null, b: WrapUpSpot | null): boolean =>
  a === b || (a !== null && b !== null && (a.at === 'flag' ? b.at === 'flag' && a.action === b.action : b.at === 'stone' && a.score === b.score));

interface QualityState {
  /** What this session runs, which a link or an earlier fall can set apart from the saved choice. */
  readonly choice: Choice;
  /** How far Auto has stepped down this session. */
  readonly step: Step;
  /** Everyone in the room, this player included. */
  readonly players: number;
  /** The room the recipe is for: the largest since Auto dropped smoke, so people leaving never bring it back. */
  readonly crowd: number;
  /** What the island draws; null in Board only. Keeps its reference while its values are unchanged. */
  readonly recipe: Recipe | null;
}

export interface PhaseBanner {
  readonly phase: Phase;
  readonly shown: boolean;
}

interface ClientState extends QualityState {
  readonly cameraMode: CameraMode;
  readonly input: InputState;
  readonly aim: Aim | null;
  /** The station whose radius the player stands in. */
  readonly station: StationId | null;
  readonly wrapUp: WrapUpSpot | null;
  /** The player is within sight of the whirlpool, close enough for its prompt. */
  readonly nearWhirlpool: boolean;
  readonly settings: Settings;
  /** Read once a mount (device.ts). */
  readonly phone: boolean;
  /** The main pointer is a finger, so the island is walked by touch (T116). Read once a mount. */
  readonly touch: boolean;
  /** Auto ran out of steps on this phone and went back to the board, which says so. */
  readonly backOnBoard: boolean;
  /** This load runs Low because Auto ran out of steps last time. */
  readonly fellBack: boolean;
  /** Whether the mounted canvas smooths its edges, fixed when it was created. Null with no canvas. */
  readonly canvasMsaa: boolean | null;
  /** Controls this browser has used, whose hint lines are gone. */
  readonly usedControls: ReadonlySet<Control>;
  readonly boardPanel: BoardPanel;
  /** The phase the room has just moved to (T95), for a moment. Not `shown` while a cover plays: then it is only read out. */
  readonly phaseBanner: PhaseBanner | null;
  readonly carry: CarryRole;
  readonly grabHint: GrabHint | null;
  /** The facilitator's setup screen is open: on the load that created the room, and from Edit setup. */
  readonly setupOpen: boolean;
  /** Last retro's health check, from the notes pasted at setup (T83). Kept for this page load only: the room never hears it. */
  readonly lastHealth: readonly NotesStatement[] | null;
  readonly console: FacilitatorConsole | null;
  /** T86: the camera trails the facilitator and the board follows their stop. This player's body stays put. */
  readonly following: boolean;
  /** The stop the followed facilitator stands at; null between stops and while not following. */
  readonly followStop: StationId | null;
  /** The camera is not at this player's own view: trailing the facilitator, or gliding there or back. */
  readonly cameraAway: boolean;
  setPhaseBanner(banner: PhaseBanner | null): void;
  setFollowing(on: boolean): void;
  setCameraAway(away: boolean): void;
  setFollowStop(stop: StationId | null): void;
  setConsole(console: FacilitatorConsole | null): void;
  toggleCamera(): void;
  setSetupOpen(open: boolean): void;
  setLastHealth(last: readonly NotesStatement[] | null): void;
  dispatchInput(event: InputEvent): void;
  /** Closing the board always returns it to the phase panel. */
  openBoard(panel: BoardPanel): void;
  setBoardPanel(panel: BoardPanel): void;
  setAim(aim: Aim | null): void;
  setStation(station: StationId | null): void;
  setWrapUp(spot: WrapUpSpot | null): void;
  setNearWhirlpool(near: boolean): void;
  setSettings(settings: Settings): void;
  /** Runs the choice now, Auto from its first step, and saves it for this device unless it is `forThisLoad` only. */
  chooseQuality(choice: Choice, forThisLoad?: boolean): void;
  stepDown(step: Step): void;
  setPlayers(players: number): void;
  setCanvasMsaa(msaa: boolean | null): void;
  setCarry(carry: CarryRole): void;
  setGrabHint(hint: GrabHint | null): void;
  markUsed(control: Control): void;
  /** Brings every hint line back. */
  showHints(): void;
}

/** Following, with the facilitator in view. Until they have a place on the island, the player keeps their own view. */
export const trailing = (s: Pick<ClientState, 'following' | 'cameraAway'>): boolean => s.following && s.cameraAway;

const storage = () => window.localStorage;

const search = () => globalThis.location?.search ?? '';

const sameRecipe = (a: Recipe, b: Recipe) => (Object.keys(a) as (keyof Recipe)[]).every((k) => a[k] === b[k]);

type Running = Pick<QualityState, 'choice' | 'step' | 'players'> & { readonly phone: boolean };

function withRecipe({ phone, ...running }: Running, last: Pick<QualityState, 'recipe' | 'crowd'> | null): QualityState {
  const q = { ...running, crowd: last && running.step >= 3 ? Math.max(last.crowd, running.players) : running.players };
  if (q.choice === 'board') return { ...q, recipe: null };
  const next = { ...recipe(q.choice, q.step, q.crowd, phone), ...(import.meta.env.DEV ? perfOverrides(search()) : {}) };
  return { ...q, recipe: last?.recipe && sameRecipe(last.recipe, next) ? last.recipe : next };
}

/** Where a page load, or a new mount on the same page, starts from the saved settings and the link. */
function startSession(settings: Settings, phone: boolean, touch: boolean) {
  const link = parseChoice(new URLSearchParams(search()).get('quality'));
  const choice = startAs(settings, link, phone);
  return {
    ...withRecipe({ choice, step: firstStep(choice, phone), players: 1, phone }, null),
    fellBack: link === null && settings.quality === 'auto' && choice === 'low',
    backOnBoard: false,
    input: restingInput(INITIAL_INPUT, choice !== 'board', touch),
    settings,
    phone,
    touch,
  };
}

export const useClientStore = create<ClientState>()((set, get) => ({
  cameraMode: 'first',
  aim: null,
  station: null,
  wrapUp: null,
  nearWhirlpool: false,
  ...startSession(loadSettings(storage), false, false),
  canvasMsaa: null,
  usedControls: loadUsed(storage),
  boardPanel: 'phase',
  phaseBanner: null,
  setPhaseBanner: (phaseBanner) => set({ phaseBanner }),
  carry: null,
  grabHint: null,
  setupOpen: false,
  setSetupOpen: (setupOpen) => set({ setupOpen }),
  lastHealth: null,
  setLastHealth: (lastHealth) => set({ lastHealth }),
  console: null,
  setConsole: (console) => set({ console }),
  following: false,
  followStop: null,
  cameraAway: false,
  setCameraAway: (cameraAway) => {
    if (get().cameraAway !== cameraAway) set({ cameraAway });
  },
  setFollowing: (following) => {
    if (get().following !== following) set({ following, followStop: null });
  },
  setFollowStop: (followStop) => {
    if (get().followStop !== followStop) set({ followStop });
  },
  toggleCamera: () => set((s) => ({ cameraMode: s.cameraMode === 'first' ? 'orbit' : 'first' })),
  dispatchInput: (event) => {
    const next = restingInput(nextInput(get().input, event), get().choice !== 'board', get().touch);
    if (next === get().input) return;
    set(boardOpen(next) ? { input: next } : { input: next, boardPanel: 'phase' });
  },
  openBoard: (panel) => {
    set({ boardPanel: panel });
    get().dispatchInput({ type: 'boardOpened' });
  },
  setBoardPanel: (boardPanel) => set({ boardPanel }),
  setAim: (aim) => {
    if (!sameAim(get().aim, aim)) set({ aim });
  },
  setStation: (station) => {
    if (get().station !== station) set({ station });
  },
  setWrapUp: (wrapUp) => {
    if (!sameSpot(get().wrapUp, wrapUp)) set({ wrapUp });
  },
  setCarry: (carry) => {
    if (get().carry !== carry) set({ carry });
  },
  setGrabHint: (grabHint) => {
    if (hintKey(get().grabHint) !== hintKey(grabHint)) set({ grabHint });
  },
  markUsed: (control) => {
    if (get().usedControls.has(control)) return;
    const usedControls = new Set(get().usedControls).add(control);
    saveUsed(storage, usedControls);
    set({ usedControls });
  },
  showHints: () => {
    resetHints(storage);
    set({ usedControls: new Set() });
  },
  setNearWhirlpool: (near) => {
    if (get().nearWhirlpool !== near) set({ nearWhirlpool: near });
  },
  setSettings: (settings) => {
    saveSettings(storage, settings);
    setMuted(!settings.sound);
    set({ settings });
  },
  chooseQuality: (choice, forThisLoad = false) => {
    if (!forThisLoad) get().setSettings({ ...get().settings, quality: choice, fell: false, islandOnPhone: choice === 'auto' });
    set((s) => ({
      ...withRecipe({ choice, step: firstStep(choice, s.phone), players: s.players, phone: s.phone }, s),
      fellBack: false,
      backOnBoard: false,
      input: restingInput(s.input, choice !== 'board', s.touch),
    }));
  },
  stepDown: (step) => {
    if (step === 5 && get().phone) {
      // The board carries every retro action, so a phone goes back to it without asking (T116).
      get().setSettings({ ...get().settings, islandOnPhone: false });
      set((s) => ({ ...withRecipe({ choice: 'board', step: 0, players: s.players, phone: true }, s), backOnBoard: true, input: restingInput(s.input, false) }));
      return;
    }
    if (step === 5) get().setSettings({ ...get().settings, fell: true });
    set((s) => withRecipe({ choice: s.choice, step, players: s.players, phone: s.phone }, s));
  },
  setPlayers: (players) => {
    if (get().players !== players) set((s) => withRecipe({ choice: s.choice, step: s.step, players, phone: s.phone }, s));
  },
  setCanvasMsaa: (canvasMsaa) => set({ canvasMsaa }),
}));

/** Starts a mount. The settings are the player's, saved in this browser, so they outlive the last one. */
export function startClientStore(phone: boolean, touch = phone): void {
  useClientStore.setState({ ...useClientStore.getInitialState(), ...startSession(useClientStore.getState().settings, phone, touch) }, true);
}

setMuted(!useClientStore.getState().settings.sound);
