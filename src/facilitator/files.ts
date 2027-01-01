import { useState } from 'react';
import { formatNotes, notesDate } from '../retro/notes';
import type { PlayerView } from '../retro/project';
import { BAR_COPY } from './copy';

/** The Finish header: as typed, or null while nothing has been, which keeps the last finish's. */
export const finishHeader = (view: PlayerView, typed: string | null): string => typed ?? view.finish?.header ?? '';

/** What the facilitator's Markdown download writes now: the finished notes in `done`, a draft before it. If D1's written line narrows, narrow it here, for example to the action table, and drop Download report and the Miro copies. */
export function notesFile(view: PlayerView, typed: string | null, now: number): { readonly text: string; readonly name: string } {
  if (view.phase === 'done' && view.finish !== null) {
    const date = notesDate(view.finish.at);
    return { text: formatNotes(view, view.finish.header, date), name: `retro-notes-${date}.md` };
  }
  const date = notesDate(now);
  return { text: formatNotes(view, finishHeader(view, typed), date, true), name: `retro-notes-draft-${date}.md` };
}

/** What the notes say, whatever the day and whether or not they are finished: Close room compares it with the last download. */
export const notesContent = (view: PlayerView, typed: string | null): string => formatNotes(view, finishHeader(view, typed), '', true);

export function download(text: string, name: string, type: 'text/markdown' | 'text/html'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/**
 * Copies `text`. When the clipboard refuses, `fallback` holds the text so the caller can
 * show it selected for Ctrl+C. The label follows the text it copied, so it resets when the text changes.
 */
export function useCopy(text: string) {
  const [copied, setCopied] = useState<{ text: string; label: string; fallback: boolean } | null>(null);
  const copy = () => {
    const refuse = () => setCopied({ text, label: BAR_COPY.extra.selected, fallback: true });
    try {
      navigator.clipboard.writeText(text).then(() => setCopied({ text, label: BAR_COPY.extra.copied, fallback: false }), refuse);
    } catch {
      refuse();
    }
  };
  const current = copied?.text === text ? copied : null;
  return { copy, label: current?.label ?? null, fallback: current?.fallback ?? false };
}
