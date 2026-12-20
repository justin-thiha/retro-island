import { create } from 'zustand';
import type { Aim } from '../world/aim';
import { sameAim } from '../world/aim';
import type { StationId } from '../world/stations/station';
import { boardOpen, INITIAL_INPUT, nextInput, type InputEvent, type InputState } from './inputMode';
import { loadSettings, saveSettings, type Settings } from './settings';

export type CameraMode = 'first' | 'orbit';
/** What the open board shows: the current phase's controls, or the crystal picker. */
export type BoardPanel = 'phase' | 'crystal';
/** T41: what the local body is doing in a player stack, for the controls hint. */
export type CarryRole = 'carried' | 'carrying' | null;

/** T78's second-screen console, as the command bar sees it. Null until this tab can open one. */
export interface FacilitatorConsole {
  /** While open, the command bar collapses to its pill (spec layouts.commandBar.pillRule). */
  readonly open: boolean;
  openConsole(): void;
  focusConsole(): void;
}

interface ClientState {
  readonly cameraMode: CameraMode;
  readonly input: InputState;
  readonly aim: Aim | null;
  /** The station whose radius the player stands in. */
  readonly station: StationId | null;
  /** The player is within sight of the whirlpool, close enough for its prompt. */
  readonly nearWhirlpool: boolean;
  readonly settings: Settings;
  readonly boardPanel: BoardPanel;
  readonly carry: CarryRole;
  /** The facilitator's setup screen is open: on the load that created the room, and from Edit setup. */
  readonly setupOpen: boolean;
  readonly console: FacilitatorConsole | null;
  setConsole(console: FacilitatorConsole | null): void;
  toggleCamera(): void;
  setSetupOpen(open: boolean): void;
  dispatchInput(event: InputEvent): void;
  /** Closing the board always returns it to the phase panel. */
  openBoard(panel: BoardPanel): void;
  setBoardPanel(panel: BoardPanel): void;
  setAim(aim: Aim | null): void;
  setStation(station: StationId | null): void;
  setNearWhirlpool(near: boolean): void;
  setSettings(settings: Settings): void;
  setCarry(carry: CarryRole): void;
}

const storage = () => window.localStorage;

export const useClientStore = create<ClientState>()((set, get) => ({
  cameraMode: 'first',
  input: INITIAL_INPUT,
  aim: null,
  station: null,
  nearWhirlpool: false,
  settings: loadSettings(storage),
  boardPanel: 'phase',
  carry: null,
  setupOpen: false,
  setSetupOpen: (setupOpen) => set({ setupOpen }),
  console: null,
  setConsole: (console) => set({ console }),
  toggleCamera: () => set((s) => ({ cameraMode: s.cameraMode === 'first' ? 'orbit' : 'first' })),
  dispatchInput: (event) => {
    const next = nextInput(get().input, event);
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
  setCarry: (carry) => {
    if (get().carry !== carry) set({ carry });
  },
  setNearWhirlpool: (near) => {
    if (get().nearWhirlpool !== near) set({ nearWhirlpool: near });
  },
  setSettings: (settings) => {
    saveSettings(storage, settings);
    set({ settings });
  },
}));
