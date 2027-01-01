import { useRetro } from '../app/store';
import { EXTRAS } from '../toys/extras';
import { EXTRAS_COPY as E } from './copy';
import './extras.css';

/**
 * The room's extras as switches (D18), shared by setup's Extras step and the command bar's
 * Extras panel. Each reflects the room's set and sends a one-extra patch. Null before the
 * first toys frame, or from a room server without extras: a note instead of switches.
 */
export function ExtrasToggles() {
  const extras = useRetro((s) => s.extras);
  const setExtras = useRetro((s) => s.setExtras);
  if (extras === null) return <p className="command-note">{E.missing}</p>;
  return (
    <div className="extras-toggles">
      {EXTRAS.map((key) => {
        const on = extras[key];
        return (
          <button key={key} type="button" className="extras-tog" data-extra={key} aria-pressed={on} data-on={String(on)} onClick={() => setExtras({ [key]: !on })}>
            <b>{E.toggles[key].label}</b>
            <span className={`extras-sw ${on ? 'on' : ''}`} aria-hidden="true" />
            <small>{E.toggles[key].description}</small>
          </button>
        );
      })}
    </div>
  );
}
