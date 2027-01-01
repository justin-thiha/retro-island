import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useClientStore } from '../../../app/clientStore';
import { boardOpen } from '../../../app/inputMode';
import { reducedMotion } from '../../../app/motion';
import { useRetro } from '../../../app/store';
import { nameIn } from '../../../retro/ownerDue';
import { isPlantedTodo } from '../../../retro/rules';
import type { ActionId } from '../../../retro/types';
import { Scene } from '../../scene/Scene';
import { Beacon, Compass, Crew, Horizon, Sky, SnowEdge } from './art';
import { Capture, EMPTY_CAPTURE } from './Capture';
import { Finished } from './Finished';
import { Flag } from './Flag';
import { rebase, toSave, unsaved, type FlagEdit } from './flagForm';
import { useWidth } from './hooks';
import { flagsPerRow, terraces, unplanted } from './layout';
import { NotPlanted } from './NotPlanted';
import { Rating } from './WrapUp';
import './summit.css';

interface Forms {
  readonly open: ActionId | null;
  readonly edits: ReadonlyMap<ActionId, FlagEdit>;
}

/** Three bursts, under two seconds. summit.css times the bursts inside it. */
const CELEBRATION_MS = 1800;

/**
 * Agree actions and Retro finished as one summit scene (art/actions/lab.html). It stays mounted across
 * Finish and Reopen, so the flags stay put and nothing typed is lost with the phase.
 */
export function SummitPanel() {
  const view = useRetro((s) => s.view);
  const celebrations = useRetro((s) => s.extras?.celebrations ?? true);
  const live = useClientStore((s) => boardOpen(s.input) && s.boardPanel === 'phase');
  const done = view.phase === 'done';

  const [capture, setCapture] = useState(EMPTY_CAPTURE);
  // One form shows at a time. Turning to another flag keeps what was typed in the last one.
  const [forms, setForms] = useState<Forms>({ open: null, edits: new Map() });
  const edits = new Map([...forms.edits].map(([id, edit]) => [id, rebase(edit, view.actions.find((a) => a.id === id) ?? edit.action)]));
  // Stored as merged, so what the room has taken stops counting as a change made here.
  if ([...edits].some(([id, edit]) => edit !== forms.edits.get(id))) setForms({ ...forms, edits });
  const dropEdits = (drop: (id: ActionId) => boolean) => setForms((now) => ({ ...now, edits: new Map([...now.edits].filter(([id]) => !drop(id))) }));
  // The store keeps only the latest rejection, so the panel remembers which flag sent the last plant or save.
  const [tried, setTried] = useState<ActionId | null>(null);
  const [atOpen] = useState(() => new Set(view.actions.map((a) => a.id)));

  // Only a finish seen live is celebrated: a reload, a late join and a board opened later start finished.
  const [was, setWas] = useState(done);
  const [finish, setFinish] = useState<'celebrating' | 'unrolling' | 'settled'>('settled');
  if (was !== done) {
    setWas(done);
    setFinish(done && live && celebrations && !reducedMotion() ? 'celebrating' : 'settled');
  }
  // Closing the board ends it, since opening it again would start the bursts over.
  if (finish !== 'settled' && !live) setFinish('settled');
  useEffect(() => {
    if (finish !== 'celebrating') return;
    const timer = setTimeout(() => setFinish('unrolling'), CELEBRATION_MS);
    return () => clearTimeout(timer);
  }, [finish]);

  const [next, setNext] = useState({ id: view.nextFacilitator, turns: 0 });
  if (next.id !== view.nextFacilitator) setNext({ id: view.nextFacilitator, turns: next.turns + 1 });

  const ground = useRef<HTMLDivElement>(null);
  const width = useWidth(ground);
  const places = terraces(view.actions.length, width);
  const rows = (places.at(-1)?.row ?? 0) + 1;
  const columns = Math.max(1, Math.min(view.actions.length, flagsPerRow(width)));

  const gone = (id: ActionId) => !view.actions.some((a) => a.id === id);
  // A form whose flag is gone (removed, or an empty draft that Finish dropped) has nowhere else to show its text.
  const leftOver = [...edits].flatMap(([id, edit]) => (done || gone(id) ? (unsaved(edit, view.players) ?? []) : []));
  const lost = unplanted(done ? capture.outcome : '', leftOver);

  return (
    <Scene backdrop={<Sky night={done} />}>
      <div className={`summit${done ? ' done' : ''}${finish === 'celebrating' ? ' celebrating' : ''}`} {...(done ? { 'data-done': '' } : { 'data-actions': '' })} data-finish-state={done ? finish : undefined}>
        {done ? (
          <Finished celebrating={finish === 'celebrating'} unrolling={finish === 'unrolling'} lost={lost} onEnd={() => setFinish('settled')} onUnrolled={() => setFinish('settled')} />
        ) : (
          <>
            <Capture fields={capture} onChange={setCapture} onAdd={() => setTried(null)} />
            {lost.length > 0 && (
              <div className="scene-sign summit-orphan">
                <NotPlanted texts={lost} onDismiss={() => dropEdits(gone)} />
              </div>
            )}
          </>
        )}

        <div ref={ground} className="summit-ground" style={{ '--columns': columns, '--rows': rows } as CSSProperties}>
          <div className="summit-horizon" aria-hidden="true">
            <Horizon />
          </div>
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className="summit-terrace" style={{ gridRow: row + 1 }} aria-hidden="true">
              <SnowEdge row={row} />
            </div>
          ))}
          {view.actions.length === 0 ? (
            <p className="scene-sign summit-none">{done ? 'No flags were planted.' : 'No flags yet. A retro can end without one.'}</p>
          ) : (
            <ul className="summit-flags" aria-label="Outcomes">
              {view.actions.map((a, i) => {
                const { row, stem } = places[i]!;
                const before = i - row * columns;
                const held = edits.get(a.id) ?? null;
                const inRow = Math.min(columns, view.actions.length - row * columns);
                return (
                  <Flag
                    key={a.id}
                    action={a}
                    // Two grid columns to a flag, so a short row can stand in the middle.
                    place={{ gridRow: row + 1, gridColumn: `${columns - inRow + before * 2 + 1} / span 2`, '--stem': `${stem}px` } as CSSProperties}
                    live={live}
                    fresh={!atOpen.has(a.id)}
                    readOnly={done}
                    edit={held}
                    open={!done && forms.open === a.id && held !== null}
                    tried={tried === a.id}
                    onTry={() => setTried(a.id)}
                    onOpen={() => setForms((now) => ({ ...now, open: a.id }))}
                    onEdit={(edit) => setForms((now) => ({ ...now, edits: new Map(now.edits).set(a.id, edit) }))}
                    onSaved={() => {
                      // It stays open for whatever was typed while the save was on its way.
                      setForms((now) => {
                        const edit = now.edits.get(a.id);
                        return now.open !== a.id || (edit && toSave(edit)) ? now : { ...now, open: null };
                      });
                    }}
                    onClose={() => dropEdits((id) => id === a.id)}
                  />
                );
              })}
            </ul>
          )}
        </div>

        <div className="summit-fore">
          <Beacon />
          <Crew />
          <div className="summit-next">
            <p className="scene-sign" role="status" data-next-facilitator={view.nextFacilitator ?? ''}>
              Next facilitator: <strong>{view.nextFacilitator === null ? 'not chosen yet' : nameIn(view.players, view.nextFacilitator)}</strong>
            </p>
            <Compass turns={next.turns} />
          </div>
        </div>
        {!done && <Rating asksConfidence={view.confidence.kind === 'open' && view.actions.some(isPlantedTodo)} />}
      </div>
    </Scene>
  );
}
