import { useMemo, useRef, useState } from 'react';
import { useRetro } from '../../../app/store';
import { Report } from '../../../report/Report';
import { finishedNotes, printedNotes } from '../../../retro/notes';
import { Fireworks, PrintCloud } from './art';
import { useEscape, useFocusHandoff } from './hooks';
import { MiroCopies } from './MiroCopies';
import { NotPlanted } from './NotPlanted';
import '../../../report/report.css';

/** Read-only: the finish, then the styled report on the sheet, and under it the same notes as the text the cloud prints at the summit. */
export function Finished({ celebrating, unrolling, lost, onEnd, onUnrolled }: {
  celebrating: boolean;
  /** The notes roll out: only straight after a celebration that ran its course. */
  unrolling: boolean;
  lost: readonly string[];
  onEnd: () => void;
  onUnrolled: () => void;
}) {
  const banner = useRef<HTMLDivElement>(null);
  useFocusHandoff(banner, '[data-draft-new]');
  return (
    <section className="summit-end" aria-label="Retro finished">
      <div ref={banner} className="scene-sign summit-banner">
        <h3 tabIndex={-1} data-finish-heading="">
          Retro finished
        </h3>
        <p>The facilitator can reopen it to fix something, and the notes stay until the room closes.</p>
        <NotPlanted texts={lost} />
      </div>
      {celebrating ? <Celebration onEnd={onEnd} /> : <Notes unrolling={unrolling} onUnrolled={onUnrolled} />}
    </section>
  );
}

function Celebration({ onEnd }: { onEnd: () => void }) {
  const skip = useRef<HTMLButtonElement>(null);
  useFocusHandoff(skip, '[data-finish-heading]');
  useEscape(true, onEnd);
  return (
    <>
      <button ref={skip} type="button" className="btn summit-skip" data-finish-skip="" onClick={onEnd}>
        Skip
      </button>
      <Fireworks />
    </>
  );
}

function Notes({ unrolling, onUnrolled }: { unrolling: boolean; onUnrolled: () => void }) {
  const view = useRetro((s) => s.view);
  const notes = useMemo(() => finishedNotes(view), [view]);
  const text = useMemo(() => printedNotes(view), [view]);
  const [open, setOpen] = useState(false);
  return (
    <>
      {notes !== null && (
        <>
          <PrintCloud />
          <div className={`summit-sheet${open ? ' open' : ''}${unrolling ? ' unrolling' : ''}`} onAnimationEnd={onUnrolled}>
            <div className="summit-roller">
              {/* A link reached with Tab is never focused under the fold. */}
              <div className="summit-report" id="summit-report" onFocus={() => setOpen(true)}>
                <Report notes={notes} />
              </div>
            </div>
            <button type="button" className="btn" data-report-toggle="" aria-expanded={open} aria-controls="summit-report" onClick={() => setOpen(!open)}>
              {open ? 'Roll the notes up' : 'Read all the notes'}
            </button>
          </div>
        </>
      )}
      <div className="scene-sign summit-copies">
        <MiroCopies view={view} />
        <details>
          <summary>Notes as plain text</summary>
          <pre tabIndex={0} aria-label="Retro notes" data-notes>
            {text}
          </pre>
        </details>
      </div>
    </>
  );
}
