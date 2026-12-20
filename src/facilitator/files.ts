import { useState } from 'react';
import { formatNotes, type NotesView } from '../retro/notes';
import { BAR_COPY } from './copy';

/** What the facilitator's Markdown download writes. If D1's written line narrows, narrow it here, for example to formatExport, and drop Download report. */
export const notesFile = (view: NotesView, header: string, date: string): string => formatNotes(view, header, date);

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
