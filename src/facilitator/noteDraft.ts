// What the topic note's text box holds against what the room holds. The command bar and the
// console can both have one open, so each takes the room's text while it has nothing unsaved.

export interface NoteDraft {
  readonly text: string;
  /** The room's note as this box last heard or sent it. */
  readonly room: string;
  /** Saves not answered yet. Views arriving meanwhile may predate them. */
  readonly saving: number;
}

export const openDraft = (room: string): NoteDraft => ({ text: room, room, saving: 0 });

/** The text to send, trimmed as the room trims it, or null when the room already has it. */
export function unsaved(d: NoteDraft): string | null {
  const text = d.text.trim();
  return text === d.room ? null : text;
}

export const typed = (d: NoteDraft, text: string): NoteDraft => ({ ...d, text });

export const sent = (d: NoteDraft, text: string): NoteDraft => ({ ...d, room: text, saving: d.saving + 1 });

/** The room's note changed. */
export function heard(d: NoteDraft, room: string): NoteDraft {
  if (d.saving > 0 || room === d.room) return d;
  return { ...d, text: unsaved(d) === null ? room : d.text, room };
}

/** A save was answered. The view it made arrives before the answer, so `room` holds it, or what the room kept if it refused. */
export function answered(d: NoteDraft, room: string, refused: boolean): NoteDraft {
  const next = { ...d, saving: d.saving - 1 };
  return refused ? { ...next, room } : heard(next, room);
}
