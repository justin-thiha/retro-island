import { useState } from 'react';
import { useRetro } from '../../../app/store';
import { useRunsRoom } from '../../../app/useRunsRoom';

/** Text that was typed but never reached the room, kept where it can be read and copied. */
export function NotPlanted({ texts, onDismiss }: { texts: readonly string[]; onDismiss?: () => void }) {
  const done = useRetro((s) => s.view.phase === 'done');
  const runsRoom = useRunsRoom();
  const all = texts.join('\n');
  const [copied, setCopied] = useState<string | null>(null);
  if (texts.length === 0) return null;
  const copy = () => {
    // Without clipboard access the text is still there to select.
    navigator.clipboard?.writeText(all).then(
      () => setCopied(all),
      () => setCopied(null),
    );
  };
  return (
    <div className="summit-lost" role="status" data-not-planted="">
      <strong>Not planted:</strong>
      {texts.map((text, i) => (
        <p key={i} data-not-planted-text="">
          {text}
        </p>
      ))}
      {done && <p>{runsRoom ? 'Reopen the retro to add it.' : 'The facilitator can reopen the retro to add it.'}</p>}
      <div className="flag-buttons">
        <button type="button" className="btn" data-not-planted-copy="" onClick={copy}>
          {copied === all ? 'Copied' : 'Copy the text'}
        </button>
        {onDismiss && (
          <button type="button" className="btn" data-not-planted-dismiss="" onClick={onDismiss}>
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
