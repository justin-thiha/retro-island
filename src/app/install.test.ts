import { expect, test } from 'vitest';
import { installOffer, loadAnswered, saveAnswered, type InstallFacts } from './install';

const chrome: InstallFacts = { answered: false, standalone: false, canPrompt: true, iosBrowser: false };
const ios: InstallFacts = { ...chrome, canPrompt: false, iosBrowser: true };

test('the browser that can prompt gets a button, iOS gets the steps, any other gets nothing', () => {
  expect(installOffer(chrome)).toBe('prompt');
  expect(installOffer(ios)).toBe('ios');
  expect(installOffer({ ...chrome, canPrompt: false })).toBeNull();
});

test('never offered inside the installed app or once answered', () => {
  for (const facts of [chrome, ios]) {
    expect(installOffer({ ...facts, standalone: true })).toBeNull();
    expect(installOffer({ ...facts, answered: true })).toBeNull();
  }
});

test('an answer is kept on the device, and blocked storage is not an error', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  expect(loadAnswered(store)).toBe(false);
  saveAnswered(store);
  expect(loadAnswered(store)).toBe(true);
  const blocked = () => {
    throw new Error('blocked');
  };
  expect(() => saveAnswered(blocked)).not.toThrow();
  expect(loadAnswered(blocked)).toBe(false);
});
