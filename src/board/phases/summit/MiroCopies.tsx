import { useEffect, useMemo, useRef, useState } from 'react';
import { copyClip } from '../../../app/clipboard';
import { actionsClip, summaryClip, themesClip, type Clip } from '../../../retro/miro';
import type { NotesView } from '../../../retro/notes';
import './miroCopies.css';

/** The three pastes for the team's Miro board, on the bar, the console and the finished board. */
export function MiroCopies({ view }: { view: NotesView }) {
  const copies = useMemo(
    () => [
      { id: 'copy-themes', label: 'Copy themes for Miro', noun: 'themes', clips: themesClip(view) },
      { id: 'copy-actions', label: 'Copy actions for Miro', noun: 'actions', clips: actionsClip(view) },
      { id: 'copy-summary', label: 'Copy summary', noun: 'summary', clips: summaryClip(view) },
    ],
    [view],
  );
  return (
    <div className="miro-copies" data-miro-copies="">
      {copies.flatMap(({ id, label, noun, clips }) =>
        clips.map((clip) => {
          const what = clip.parts === 1 ? noun : `${noun}, part ${clip.part} of ${clip.parts}`;
          return <ClipButton key={`${id}-${clip.part}`} id={id} label={clip.parts === 1 ? label : `Copy ${what}`} what={what} clip={clip} />;
        }),
      )}
    </div>
  );
}

/** Copies `clip`. When the clipboard refuses, shows the content selected, so Ctrl+C copies it with its table or list. */
function ClipButton({ id, label, what, clip }: { id: string; label: string; what: string; clip: Clip }) {
  const [last, setLast] = useState<{ html: string; copied: boolean } | null>(null);
  const fallback = useRef<HTMLDivElement>(null);
  // An outcome for content that has since changed says nothing about the new content.
  const outcome = last?.html === clip.html ? last : null;
  useEffect(() => {
    if (last?.copied === false && fallback.current) getSelection()?.selectAllChildren(fallback.current);
  }, [last]);
  return (
    <>
      <button
        type="button"
        className="btn"
        data-command={id}
        data-part={clip.part}
        onClick={() => void copyClip(clip).then((copied) => setLast({ html: clip.html, copied }))}
      >
        {outcome === null ? label : outcome.copied ? `Copied ${what}` : `Selected ${what}: press Ctrl+C`}
      </button>
      {outcome?.copied === false && (
        // Safe as HTML: miro.ts escapes every string it puts in a clip.
        <div className="miro-fallback" data-command-field={id} ref={fallback} dangerouslySetInnerHTML={{ __html: clip.html }} />
      )}
    </>
  );
}
