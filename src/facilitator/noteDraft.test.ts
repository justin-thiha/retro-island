import { expect, test } from 'vitest';
import { answered, heard, openDraft, sent, typed, unsaved } from './noteDraft';

test('only a change is worth sending, and a trailing space is not one', () => {
  const d = openDraft('Split the job');
  expect(unsaved(d)).toBeNull();
  expect(unsaved(typed(d, 'Split the job '))).toBeNull();
  expect(unsaved(typed(d, ' Split it '))).toBe('Split it');
  expect(unsaved(typed(d, ''))).toBe('');
});

test("the other surface's change shows, unless this one has unsaved typing", () => {
  expect(heard(openDraft('a'), 'b').text).toBe('b');
  const typing = heard(typed(openDraft('a'), 'mine'), 'b');
  expect(typing.text).toBe('mine');
  expect(unsaved(typing)).toBe('mine');
});

test('a save keeps the text as typed, its trailing space included, and does not send twice', () => {
  const saving = sent(typed(openDraft(''), 'Split '), 'Split');
  expect(unsaved(saving)).toBeNull();
  expect(answered(heard(saving, 'Split'), 'Split', false)).toEqual({ text: 'Split ', room: 'Split', saving: 0 });
});

test('an older view arriving during a newer save never puts the old text back', () => {
  let d = sent(typed(openDraft(''), 'a'), 'a');
  d = sent(typed(d, 'ab'), 'ab');
  d = answered(heard(d, 'a'), 'a', false);
  expect(d.text).toBe('ab');
  d = answered(heard(d, 'ab'), 'ab', false);
  expect(d).toEqual({ text: 'ab', room: 'ab', saving: 0 });
});

test('a refused save keeps the typing and stays unsaved', () => {
  const d = answered(sent(typed(openDraft('a'), 'ab'), 'ab'), 'a', true);
  expect(d.text).toBe('ab');
  expect(unsaved(d)).toBe('ab');
});
