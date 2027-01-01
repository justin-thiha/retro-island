// How an open action or experiment travels from one retro's export to the next retro's
// signposts (D21): one readable line each, `outcome | owner | due | kind | retros waited: N`,
// under a `Carry forward:` line. Its age is never stored on an action: it is read off the
// signpost the action came from.

import { oneLine } from './export';
import { NONE } from './ownerDue';
import { LIMITS } from './rules';
import { TODO_KINDS, type Action, type PreviousAction, type PreviousInput } from './types';

export const CARRY_HEADING = 'Carry forward:';

const WAITED = /^retros waited: (\d{1,3})$/i;

/** A table or carry cell on one line, its own bars escaped. */
export const barCell = (text: string | null): string => oneLine(text ?? '').replaceAll('|', '\\|') || NONE;
export const splitBars = (row: string): string[] => row.split(/(?<!\\)\|/).map((f) => f.replaceAll('\\|', '|').trim());

/** An owner or due of `-` means nobody or no date, and comes back as `-`. */
export function formatCarry({ text, ownerHint, due, kind, waited }: Required<PreviousInput>): string {
  return [barCell(text), barCell(ownerHint), barCell(due), kind, `retros waited: ${waited}`].join(' | ');
}

/** Null for a line of any other shape. */
export function parseCarry(line: string): Required<PreviousInput> | null {
  const [text = '', ownerHint = '', due = '', kindCell = '', waitedCell = '', ...more] = splitBars(line);
  const kind = TODO_KINDS.find((k) => k === kindCell.toLowerCase());
  const waited = WAITED.exec(waitedCell)?.[1];
  return kind === undefined || waited === undefined || more.length > 0 ? null : { text, ownerHint, due, kind, waited: Number(waited) };
}

/** An item's age once this retro has passed without it being done. */
export const nextAge = ({ waited }: Pick<PreviousAction, 'waited'>): number => Math.min(waited + 1, LIMITS.waited);

/** What a signpost shows: once its draft flag waits at the summit, this retro counts too. */
export const signpostAge = (p: Pick<PreviousAction, 'waited' | 'status'>): number =>
  p.status.kind === 'carried' || p.status.kind === 'rescoped' ? nextAge(p) : p.waited;

/** How many retros an action has waited: 0 unless it came from a signpost. */
export function actionAge(previous: readonly PreviousAction[], { from }: Pick<Action, 'from'>): number {
  const prev = from === null ? undefined : previous.find((p) => p.id === from);
  return prev === undefined ? 0 : nextAge(prev);
}

export const retrosText = (n: number): string => `${n} ${n === 1 ? 'retro' : 'retros'}`;
/** Beside a signpost, whose items are all at least from last retro. */
export const waitedText = (n: number): string => (n === 0 ? 'new last retro' : `waited ${retrosText(n)}`);
