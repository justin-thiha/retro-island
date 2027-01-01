import { beforeEach, expect, test, vi } from 'vitest';
import { SETTINGS_KEY } from './settings';

const data = new Map<string, string>();

/** A fresh page load with this link, keeping what earlier ones stored. */
async function load(search = '') {
  vi.resetModules();
  vi.stubGlobal('location', { search });
  vi.stubGlobal('window', {
    localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
  });
  const { useClientStore, startClientStore } = await import('./clientStore');
  return { get: useClientStore.getState, start: startClientStore };
}

const stored = () => JSON.parse(data.get(SETTINGS_KEY) ?? '{}') as Record<string, unknown>;

beforeEach(() => data.clear());

test('a choice runs at once and on the next load', async () => {
  const a = await load();
  expect(a.get().choice).toBe('auto');
  a.get().chooseQuality('low');
  expect(a.get().recipe).toMatchObject({ dpr: 1, frameHz: 30 });
  expect((await load()).get().choice).toBe('low');
});

test('a link sets one load and leaves the stored choice alone', async () => {
  (await load()).get().chooseQuality('high');
  expect((await load('?quality=low')).get().choice).toBe('low');
  expect(stored().quality).toBe('high');
  expect((await load()).get().choice).toBe('high');
});

test('Auto that reached its last step starts the next load on Low and says so, until Auto is chosen again', async () => {
  const a = await load();
  a.get().stepDown(4);
  expect((await load()).get()).toMatchObject({ choice: 'auto', fellBack: false });
  a.get().stepDown(5);
  const b = await load();
  expect(b.get()).toMatchObject({ choice: 'low', fellBack: true });
  expect((await load('?quality=low')).get()).toMatchObject({ choice: 'low', fellBack: false });
  b.get().chooseQuality('auto');
  expect(b.get()).toMatchObject({ choice: 'auto', step: 0 });
  expect((await load()).get()).toMatchObject({ choice: 'auto', fellBack: false });
});

test('changing another setting keeps the choice and the fall', async () => {
  const a = await load();
  a.get().stepDown(5);
  a.get().setSettings({ ...a.get().settings, fov: 90 });
  expect(stored()).toMatchObject({ fov: 90, quality: 'auto', fell: true });
});

test('the recipe follows the step and the room, and keeps its reference while nothing it holds changes', async () => {
  const { get } = await load();
  get().setPlayers(6);
  const high = get().recipe;
  get().setPlayers(7);
  expect(get().recipe).toBe(high);
  get().stepDown(3);
  expect(get().recipe).toMatchObject({ shadows: false, smoke: false, oneTagOverlay: true });
});

test('people leaving never bring back what Auto dropped, and choosing Auto again does', async () => {
  const { get } = await load();
  get().setPlayers(7);
  get().stepDown(3);
  const dropped = get().recipe;
  get().setPlayers(6);
  expect(get().recipe).toBe(dropped);
  get().stepDown(4);
  expect(get().recipe).toMatchObject({ smoke: false, oneTagOverlay: true, ink: false });
  get().chooseQuality('auto');
  expect(get().recipe).toMatchObject({ smoke: true, oneTagOverlay: false, ink: true });
});

test('someone who picks Low after a fall is not told it was slow', async () => {
  (await load()).get().stepDown(5);
  const { get } = await load();
  expect(get().fellBack).toBe(true);
  get().chooseQuality('high');
  get().chooseQuality('low');
  expect(get().fellBack).toBe(false);
});

test('Board only has no recipe and rests on the board, whatever closes over it', async () => {
  const { get } = await load('?quality=board');
  const events = ['joined', 'boardClosed', 'setupOpened', 'setupClosed', 'helpOpened', 'helpClosed', 'fieldFocused', 'fieldBlurred', 'lockAcquired', 'lockLost'] as const;
  expect(get()).toMatchObject({ recipe: null, input: { mode: 'board' } });
  for (const type of events) {
    get().dispatchInput({ type });
    expect(get().input.mode).not.toBe('explore');
  }
  expect(get().input).toEqual({ mode: 'board' });
});

test('choosing Board only on the island opens the board, and joining after leaving it on the join screen lands on the island', async () => {
  const { get } = await load();
  get().dispatchInput({ type: 'lockAcquired' });
  get().chooseQuality('board');
  expect(get().input).toEqual({ mode: 'board' });
  get().chooseQuality('high');
  get().dispatchInput({ type: 'joined' });
  expect(get().input).toEqual({ mode: 'explore', locked: false });
});

test('a second mount on the page starts from the saved choice, not the first load', async () => {
  const { get, start } = await load();
  get().chooseQuality('board');
  get().setSetupOpen(true);
  start(false);
  expect(get()).toMatchObject({ choice: 'board', recipe: null, input: { mode: 'board' }, setupOpen: false });
});

test('Board only taken for one load leaves the stored choice alone', async () => {
  const { get } = await load();
  get().chooseQuality('high');
  get().chooseQuality('board', true);
  expect(get()).toMatchObject({ choice: 'board', recipe: null });
  expect((await load()).get().choice).toBe('high');
});

test('a phone starts on Board only without being told it was slow, and opens the island from then on once it has asked', async () => {
  const a = await load();
  a.start(true);
  expect(a.get()).toMatchObject({ choice: 'board', recipe: null, phone: true, fellBack: false, input: { mode: 'board' } });
  expect(data.size).toBe(0);
  a.get().chooseQuality('auto');
  a.get().dispatchInput({ type: 'boardClosed' });
  expect(a.get()).toMatchObject({ choice: 'auto', input: { mode: 'explore' } });
  const b = await load();
  b.start(true);
  expect(b.get().choice).toBe('auto');
  b.get().chooseQuality('board');
  const c = await load();
  c.start(true);
  expect(c.get().choice).toBe('board');
});

test('a phone whose island runs too slowly goes back to the board, says so, and starts there next time', async () => {
  const a = await load();
  a.start(true);
  a.get().chooseQuality('auto');
  a.get().dispatchInput({ type: 'boardClosed' });
  expect(a.get()).toMatchObject({ step: 4, recipe: { dpr: 1, frameHz: 30, shadows: false }, input: { mode: 'explore', touch: true } });
  a.get().stepDown(5);
  expect(a.get()).toMatchObject({ choice: 'board', recipe: null, backOnBoard: true, input: { mode: 'board' } });
  const b = await load();
  b.start(true);
  expect(b.get()).toMatchObject({ choice: 'board', fellBack: false, backOnBoard: false });
  a.get().chooseQuality('auto');
  expect(a.get()).toMatchObject({ choice: 'auto', step: 4, backOnBoard: false });
});

test('a tablet is walked by touch and keeps the laptop steps', async () => {
  const a = await load();
  a.start(false, true);
  expect(a.get()).toMatchObject({ choice: 'auto', step: 0, phone: false, input: { mode: 'explore', touch: true } });
  a.get().stepDown(5);
  expect(a.get()).toMatchObject({ choice: 'auto', step: 5, backOnBoard: false });
});
