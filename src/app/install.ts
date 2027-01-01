// The offer to install the app, made on the join screen until it is taken or dismissed. main.tsx starts
// it, before the first render; a page that never does, such as the embed's host, never offers.
import { useSyncExternalStore } from 'react';

export const INSTALL_KEY = 'retro-island.install';

/** `prompt`: the browser has its own dialog to open. `ios`: Safari has none, so the hint says where to tap. */
export type InstallOffer = 'prompt' | 'ios' | null;

export interface InstallFacts {
  /** Installed or dismissed on this device before. */
  readonly answered: boolean;
  /** This page is the installed app. */
  readonly standalone: boolean;
  readonly canPrompt: boolean;
  /** iOS alone has `navigator.standalone`, false in the browser. */
  readonly iosBrowser: boolean;
}

export function installOffer({ answered, standalone, canPrompt, iosBrowser }: InstallFacts): InstallOffer {
  if (answered || standalone) return null;
  return canPrompt ? 'prompt' : iosBrowser ? 'ios' : null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadAnswered(store: () => Store): boolean {
  try {
    return store().getItem(INSTALL_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveAnswered(store: () => Store): void {
  try {
    store().setItem(INSTALL_KEY, 'answered');
  } catch {
    // Blocked storage only means the offer is made again next visit.
  }
}

/** Not in TypeScript's DOM types: only Chromium has it. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const store = () => localStorage;
let prompt: InstallPromptEvent | null = null;
let offer: InstallOffer = null;
const listeners = new Set<() => void>();

function decide(answered: boolean): void {
  const ios = (navigator as { standalone?: boolean }).standalone;
  const standalone = ios === true || matchMedia('(display-mode: standalone)').matches;
  offer = installOffer({ answered, standalone, canPrompt: prompt !== null, iosBrowser: ios === false });
  for (const l of listeners) l();
}

export function startInstallHint(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    prompt = event as InstallPromptEvent;
    decide(loadAnswered(store));
  });
  window.addEventListener('appinstalled', answerInstall);
  decide(loadAnswered(store));
}

/** The offer was taken or dismissed. It is not made again on this device. */
export function answerInstall(): void {
  saveAnswered(store);
  decide(true);
}

/** Opens the browser's own dialog, which it allows once. */
export function install(): void {
  void prompt?.prompt().catch(() => {});
  answerInstall();
}

export function useInstallOffer(): InstallOffer {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => offer,
  );
}
