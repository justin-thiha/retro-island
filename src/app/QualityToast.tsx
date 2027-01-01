import { useEffect, useState } from 'react';
import { useClientStore } from './clientStore';
import type { Step } from './quality';
import './quality.css';

type Notice = Exclude<Step, 0> | 'low';

const COPY: Readonly<Record<Notice, string>> = {
  1: 'Running slowly, so the picture is a little softer.',
  2: 'Running slowly, so shadows are off.',
  3: 'Running slowly, so chimney smoke is off.',
  4: 'Running slowly, so the ink outlines are off.',
  5: 'Still running slowly. Board only runs the retro without the 3D island.',
  low: 'The island ran slowly last time, so it starts on Low. Change it in Settings on the board.',
};

const SHOWN_MS = 6000;

/** Says what Auto just gave up, then goes. Its last step offers Board only and waits for an answer. */
export function QualityToast() {
  const notice = useClientStore((s): Notice | null => (s.choice === 'auto' && s.step !== 0 && !s.phone ? s.step : s.choice === 'low' && s.fellBack ? 'low' : null));
  const locked = useClientStore((s) => s.input.mode === 'explore' && s.input.locked);
  const touch = useClientStore((s) => s.touch);
  const [gone, setGone] = useState<Notice | null>(null);
  useEffect(() => {
    setGone(null);
    if (notice === null || notice === 5) return;
    const timer = setTimeout(() => setGone(notice), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  if (notice === null || notice === gone) return null;
  return (
    <div className={`chip quality-toast${touch ? ' over-controls' : ''}`} role="status" data-quality-toast={notice}>
      <p>{COPY[notice]}</p>
      {notice === 5 && (
        <>
          <div className="quality-actions">
            <button type="button" className="btn" data-quality-action="board" onClick={() => useClientStore.getState().chooseQuality('board')}>
              Board only
            </button>
            <button type="button" className="btn" data-quality-action="stay" onClick={() => setGone(notice)}>
              Stay here
            </button>
          </div>
          {locked && <p className="quality-free">Press Esc to free the mouse.</p>}
        </>
      )}
    </div>
  );
}
