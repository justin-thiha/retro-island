import { useRetro } from '../../../app/store';
import { LIMITS } from '../../../retro/rules';
import { pastDue } from './due';
import { unfilled, type OwnerDue } from './ownerDueForm';

const NEEDS = { 'owner-name': 'Type their name.', 'due-date': 'Pick the date.' } as const;

/** The owner and due controls, shared by the add form and each flag's form. `field` is the data attribute that names them. */
export function OwnerDueFields({
  field,
  value,
  saved,
  onChange,
}: {
  field: 'data-draft-field' | 'data-flag-field';
  value: OwnerDue;
  /** The flag's saved owner, as OwnerDue holds it: still offered after they leave. */
  saved?: string;
  onChange: (value: OwnerDue) => void;
}) {
  const players = useRetro((s) => s.view.players);
  const present = players.filter((p) => p.present);
  const gone = [...new Set([value.owner, saved ?? 'team'])].filter(
    (o) => o !== 'team' && o !== 'outside' && o !== 'none' && !present.some((p) => p.id === o),
  );
  const missing = unfilled(value);
  return (
    <>
      <label>
        Owner
        <select value={value.owner} {...{ [field]: 'owner' }} onChange={(e) => onChange({ ...value, owner: e.target.value })}>
          <option value="team">The team</option>
          {present.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {gone.map((id) => {
            const away = players.find((p) => p.id === id);
            return (
              <option key={id} value={id}>
                {away ? `${away.name} (away)` : 'Someone who left'}
              </option>
            );
          })}
          <option value="outside">Someone outside...</option>
          <option value="none">No owner</option>
        </select>
      </label>
      {value.owner === 'outside' && (
        <label>
          Their name
          <input type="text" maxLength={LIMITS.longText} value={value.name} {...{ [field]: 'owner-name' }} onChange={(e) => onChange({ ...value, name: e.target.value })} />
        </label>
      )}
      <label>
        Due or review by
        <select value={value.due} {...{ [field]: 'due' }} onChange={(e) => onChange({ ...value, due: e.target.value as OwnerDue['due'] })}>
          <option value="next-retro">Next retro</option>
          <option value="date">On a date...</option>
          <option value="none">No date</option>
        </select>
      </label>
      {value.due === 'date' && (
        <label>
          Date
          <input type="date" value={value.date} {...{ [field]: 'due-date' }} onChange={(e) => onChange({ ...value, date: e.target.value })} />
        </label>
      )}
      {value.due === 'date' && pastDue(value.date, Date.now()) && (
        <p className="flag-meta flag-wide flag-warning" role="status" data-flag-past={value.date}>
          That date has already passed. Plant it anyway, or pick a later one.
        </p>
      )}
      {missing && (
        <p className="flag-meta flag-wide" role="status" data-flag-missing={missing}>
          {NEEDS[missing]}
        </p>
      )}
    </>
  );
}
