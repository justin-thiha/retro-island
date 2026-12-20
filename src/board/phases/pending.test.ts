import { describe, expect, test } from 'vitest';
import type { RoomError } from '../../net/retroRoom';
import { restoreRefused, singleFlight } from './pending';

describe('restoreRefused', () => {
  test('an empty box gets the refused text back as it was', () => {
    expect(restoreRefused('first card', '', '\n')).toBe('first card');
    expect(restoreRefused('first card', '  ', '\n')).toBe('first card');
  });

  test('text typed meanwhile is kept after the refused text', () => {
    expect(restoreRefused('first card', 'second card', '\n')).toBe('first card\nsecond card');
    expect(restoreRefused('first flag', 'second flag', ' ')).toBe('first flag second flag');
  });
});

describe('singleFlight', () => {
  const request = () => {
    let answer!: (a: RoomError | null) => void;
    const promise = new Promise<RoomError | null>((r) => (answer = r));
    return { send: () => promise, answer };
  };
  const settled = () => new Promise((r) => setTimeout(r));

  test('drops a second request until the first is answered', async () => {
    const flight = singleFlight();
    const first = request();
    const answers: (RoomError | null)[] = [];
    let sends = 0;
    const send = () => (sends++, first.send());
    flight.run(send, (a) => answers.push(a));
    flight.run(send, (a) => answers.push(a));
    expect(sends).toBe(1);
    first.answer({ code: 'offline' });
    await settled();
    expect(answers).toEqual([{ code: 'offline' }]);
    flight.run(send, (a) => answers.push(a));
    expect(sends).toBe(2);
  });

  test('after cancel the old answer is not delivered and the next request is sent', async () => {
    const flight = singleFlight();
    const first = request();
    const second = request();
    const answers: string[] = [];
    flight.run(first.send, () => answers.push('first'));
    flight.cancel();
    let sent = false;
    flight.run(() => ((sent = true), second.send()), () => answers.push('second'));
    expect(sent).toBe(true);
    first.answer(null);
    second.answer(null);
    await settled();
    expect(answers).toEqual(['second']);
  });

  test('a send that throws or rejects frees the next request', async () => {
    const flight = singleFlight();
    flight.run(() => {
      throw new Error('boom');
    });
    await settled();
    flight.run(() => Promise.reject(new Error('boom')));
    await settled();
    let sent = false;
    flight.run(() => ((sent = true), Promise.resolve(null)));
    expect(sent).toBe(true);
  });
});
