import { notesDate } from '../../../retro/notes';

/** True when `due` (YYYY-MM-DD) is before the local calendar day of `now`. A warning only: the room accepts it. */
export function pastDue(due: string, now: number): boolean {
  return due !== '' && due < notesDate(now);
}
