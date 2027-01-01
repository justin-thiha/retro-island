import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { plateInk } from '../../board/plate';
import { KIND_LABEL, statusLabel } from '../../board/phases/review/ReviewPanel';
import type { RoomClient } from '../../net/room';
import { retrosText } from '../../retro/carry';
import type { OutcomeKind, PrevStatus } from '../../retro/types';
import { COLUMN_LOOK } from '../../world/look/palette';
import { useRetroView } from '../../world/useRetroView';
import { useClientStore } from '../clientStore';
import { nextShown, PREVIEW_LINGER_MS, previewOf, said, type CardPreview, type FlagPreview, type Preview, type Shown, type SignpostPreview } from './preview';
import './hover-preview.css';

// Darker cousins of the island's cloth, lantern and board colours, so the label reads on the cream panel.
const FLAG_LOOK: Readonly<Record<OutcomeKind, { readonly accent: string; readonly planted: string; readonly draft: string }>> = {
  action: { accent: '#B8304F', planted: 'Planted flag', draft: 'Draft flag' },
  experiment: { accent: '#0B756B', planted: 'Experiment', draft: 'Draft experiment' },
  insight: { accent: '#8A5200', planted: 'Insight', draft: 'Draft insight' },
};
const SIGN_ACCENT: Record<PrevStatus['kind'], string> = {
  open: '#7A4A28',
  done: '#4A5263',
  carried: COLUMN_LOOK.green.board,
  rescoped: COLUMN_LOOK.blue.board,
};

/** The aimed card, flag or signpost just below the crosshair, read only from this player's view. */
export function HoverPreview({ room }: { room: RoomClient }) {
  const view = useRetroView(room);
  // Not the whole aim: its distance changes on almost every frame of a walk.
  const aimed = useClientStore(useShallow((s) => s.aim && { kind: s.aim.kind, id: s.aim.id }));
  const exploring = useClientStore((s) => s.input.mode === 'explore');
  const [shown, setShown] = useState<Shown>(null);

  useEffect(() => {
    setShown((s) => nextShown(s, view ? previewOf(view, aimed) : null, performance.now()));
  }, [view, aimed]);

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
  const { column, author } = preview;
  return (
    <Shell
      id={preview.id}
      kind={preview.onlyYou ? 'own' : 'revealed'}
      accent={COLUMN_LOOK[column.colour].board}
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

function Facts({ rows, empty = 'Not set' }: { rows: readonly (readonly [string, string, string | null])[]; empty?: string }) {
  return (
    <dl className="hover-preview-facts">
      {rows.map(([key, label, value]) => (
        <div key={key} data-preview-fact={key} data-empty={value === null ? '' : undefined}>
          <dt>{label}</dt>
          <dd>{value ?? empty}</dd>
        </div>
      ))}
    </dl>
  );
}

function FlagPanel({ preview }: { preview: FlagPreview }) {
  const planted = preview.stage === 'planted';
  const look = FLAG_LOOK[preview.outcomeKind];
  return (
    <Shell id={preview.id} kind="flag" accent={look.accent} label={planted ? look.planted : look.draft} extra={{ 'data-preview-stage': preview.stage, 'data-preview-outcome-kind': preview.outcomeKind }}>
      <p data-preview-text>{preview.outcome || 'No outcome yet'}</p>
      <Facts
        empty="-"
        rows={[
          ...(preview.outcomeKind === 'insight' ? [] : ([['owner', 'Owner', preview.owner], ['due', 'Due', preview.due]] as const)),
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
      label={`Last retro: ${statusLabel({ kind: preview.outcomeKind, status })}`}
      extra={{ 'data-preview-status': status.kind }}
    >
      <p data-preview-text>{preview.text}</p>
      <Facts
        rows={[
          ['owner', 'Owner', preview.owner],
          ['due', 'Due', preview.due],
          ['kind', 'Kind', KIND_LABEL[preview.outcomeKind]],
          ['waited', 'Waited', preview.waited === 0 ? 'New last retro' : retrosText(preview.waited)],
        ]}
      />
      {status.kind === 'rescoped' && (
        <div className="hover-preview-rescope" data-preview-rescope>
          <p className="hover-preview-sub">Re-scoped to</p>
          <p data-preview-rescope-text>{status.outcome}</p>
          <Facts
            rows={[
              ['rescope-owner', 'Owner', said(status.ownerHint)],
              ['rescope-due', 'Due', status.due],
            ]}
          />
        </div>
      )}
    </Shell>
  );
}
