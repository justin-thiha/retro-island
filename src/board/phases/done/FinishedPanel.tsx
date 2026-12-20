import { useMemo } from 'react';
import { useRetro } from '../../../app/store';
import { Report } from '../../../report/Report';
import { finishedNotes, printedNotes } from '../../../retro/notes';
import '../../../report/report.css';
import './finished.css';

/** Read-only: the styled report, and under it the same notes as the text the cloud prints at the summit. */
export function FinishedPanel() {
  const view = useRetro((s) => s.view);
  const notes = useMemo(() => finishedNotes(view), [view]);
  const text = useMemo(() => printedNotes(view), [view]);
  return (
    <div className="finished" data-done>
      <p className="finished-note">The retro is finished. Nothing more can change; the notes stay until the facilitator closes the room.</p>
      {notes !== null && (
        <div className="finished-report">
          <Report notes={notes} />
        </div>
      )}
      <details className="finished-text">
        <summary>Notes as plain text</summary>
        <pre className="finished-notes" tabIndex={0} aria-label="Retro notes" data-notes>
          {text}
        </pre>
      </details>
    </div>
  );
}
