import type { Mood } from '../retro/types';

/** One row per Mood, indexed by the mood value. The board and the campfire both read it. */
export const MOOD_INFO: Readonly<Record<Mood, { readonly label: string; readonly colour: string }>> = {
  0: { label: 'Rough', colour: '#7C8FD9' },
  1: { label: 'Flat', colour: '#9AD0E8' },
  2: { label: 'Okay', colour: '#F5D76E' },
  3: { label: 'Good', colour: '#F5A65B' },
  4: { label: 'Great', colour: '#F2711C' },
};
