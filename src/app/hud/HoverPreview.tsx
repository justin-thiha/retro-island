import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { COLUMN_INFO } from '../../board/phases';
import { plateInk } from '../../board/plate';
import { STATUS_LABEL } from '../../board/phases/review/ReviewPanel';
import type { RoomClient } from '../../net/room';
import type { PrevStatus } from '../../retro/types';
import { useRetroView } from '../../world/useRetroView';
import { useClientStore } from '../clientStore';
import { nextShown, PREVIEW_LINGER_MS, previewOf, type CardPreview, type FlagPreview, type Preview, type Shown, type SignpostPreview } from './preview';
import './hover-preview.css';

// Darker cousins of the island's flag and board colours, so the label reads on the cream panel.
const FLAG_ACCENT = '#B8304F';
const SIGN_ACCENT: Record<PrevStatus['kind'], string> = {
  open: '#7A4A28',
  done: '#4A5263',
  carried: COLUMN_INFO.well.colour,
  rescoped: COLUMN_INFO.ask.colour,
};

/** The aimed card, flag or signpost just below the crosshair, read only from this player's view. */
export function HoverPreview({ room }: { room: RoomClient }) {
  const view = useRetroView(room);
  const aim = useClientStore((s) => s.aim);
  const exploring = useClientStore((s) => s.input.mode === 'explore');
  const [shown, setShown] = useState<Shown>(null);

  useEffect(() => {
    setShown((s) => nextShown(s, view ? previewOf(view, aim) : null, performance.now()));
  }, [view, aim]);

  // The store only reports aim changes, so the end of a linger needs its own timer.
  useEffect(() => {
    if (shown?.missedAt == null) return;
    const left = PREVIEW_LINGER_MS - (performance.now() - shown.missedAt);
    const timer = setTimeout(() => setShown((s) => (s === shown ? nextShown(s, null, performance.now()) : s)), Math.max(0, left) + 1);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!exploring || !shown) return null;
  return <Panel preview={shown.preview} />;
}

function Panel({ preview }: { preview: Preview }) {
  switch (preview.kind) {
    case 'card':
      return <CardPanel preview={preview} />;
    case 'flag':
      return <FlagPanel preview={preview} />;
    case 'signpost':
      return <SignpostPanel preview={preview} />;
  }
}

function Shell({ id, kind, accent, label, aside, children, extra }: { id: string; kind: string; accent: string; label: string; aside?: ReactNode; children: ReactNode; extra?: Record<string, string> }) {
  return (
    <div className="hover-preview" data-preview={id} data-preview-kind={kind} {...extra} style={{ '--accent': accent } as CSSProperties}>
      <header>
        <span className="hover-preview-label">{label}</span>
        {aside}
      </header>
      {children}
    </div>
  );
}

function CardPanel({ preview }: { preview: CardPreview }) {
  const column = COLUMN_INFO[preview.column];
  const author = preview.author;
  return (
    <Shell
      id={preview.id}
      kind={preview.onlyYou ? 'own' : 'revealed'}
      accent={column.colour}
      label={column.question}
      aside={
        author && (
          <span
            className="hover-preview-author"
            data-author-plate={author.initials}
            style={{ background: author.colour, color: plateInk(author.colour) }}
          >
            {author.initials}
          </span>
        )
      }
    >
      <p data-preview-text>{preview.text}</p>
      {preview.onlyYou && <p className="hover-preview-note">Only you can see this</p>}
    </Shell>
  );
}

function Facts({ rows }: { rows: readonly (readonly [string, string, string | null])[] }) {
  return (
    <dl className="hover-preview-facts">
      {rows.map(([key, label, value]) => (
        <div key={key} data-preview-fact={key} data-empty={value === null ? '' : undefined}>
          <dt>{label}</dt>
          <dd>{value ?? 'Not set'}</dd>
        </div>
      ))}
    </dl>
  );
}

function FlagPanel({ preview }: { preview: FlagPreview }) {
  const planted = preview.stage === 'planted';
  const owner = preview.owner && (preview.owner.hint ? `${preview.owner.name} (suggested)` : preview.owner.name);
  return (
    <Shell id={preview.id} kind="flag" accent={FLAG_ACCENT} label={planted ? 'Planted flag' : 'Draft flag'} extra={{ 'data-preview-stage': preview.stage }}>
      <p data-preview-text>{preview.outcome || 'No outcome yet'}</p>
      <Facts
        rows={[
          ['owner', 'Owner', owner],
          ['due', 'Due', preview.due],
          ...(preview.link ? [['link', 'Link', preview.link] as const] : []),
          ...(preview.progress ? [['progress', 'Progress', preview.progress] as const] : []),
        ]}
      />
      {!planted && <p className="hover-preview-note">Not planted yet</p>}
    </Shell>
  );
}

function SignpostPanel({ preview }: { preview: SignpostPreview }) {
  const { status } = preview;
  return (
    <Shell
      id={preview.id}
      kind="signpost"
      accent={SIGN_ACCENT[status.kind]}
      label={`Last retro: ${STATUS_LABEL[status.kind]}`}
      extra={{ 'data-preview-status': status.kind }}
    >
      <p data-preview-text>{preview.text}</p>
      <Facts
        rows={[
          ['owner', 'Owner', preview.owner],
          ['due', 'Due', preview.due],
        ]}
      />
      {status.kind === 'rescoped' && (
        <div className="hover-preview-rescope" data-preview-rescope>
          <p className="hover-preview-sub">Re-scoped to</p>
          <p data-preview-rescope-text>{status.outcome}</p>
          <Facts
            rows={[
              ['rescope-owner', 'Owner', status.ownerHint || null],
              ['rescope-due', 'Due', status.due],
            ]}
          />
        </div>
      )}
    </Shell>
  );
}
