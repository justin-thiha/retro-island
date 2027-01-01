import type { Clip } from '../retro/miro';

/**
 * Puts both forms of `clip` on the clipboard as one item. False when the browser refuses or
 * cannot. Call it first thing in a click handler: some browsers allow the write only from there.
 */
export function copyClip(clip: Pick<Clip, 'html' | 'text'>): Promise<boolean> {
  try {
    const item = new ClipboardItem({
      'text/html': new Blob([clip.html], { type: 'text/html' }),
      'text/plain': new Blob([clip.text], { type: 'text/plain' }),
    });
    return navigator.clipboard.write([item]).then(
      () => true,
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}
