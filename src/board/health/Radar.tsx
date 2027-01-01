import { SCORES } from '../../retro/types';
import { HALF, outline, RADIUS, ring, spot, type Series } from './shape';
import './health.css';

/** The averages on numbered axes, as plain SVG. The numbers key to the list beside it, which holds the values as text. */
export function Radar({ now, last = null, label }: { now: Series; last?: Series | null; label: string }) {
  const n = now.length;
  const series = [...(last === null ? [] : [{ id: 'last', values: last }]), { id: 'now', values: now }];
  return (
    <svg className="radar" viewBox={`${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`} role="img" aria-label={label} data-radar={n}>
      {SCORES.map((s) => (
        <path key={s} className="radar-ring" d={ring(n, s)} />
      ))}
      {now.map((_, i) => {
        const end = spot(i, n, SCORES.length);
        const name = spot(i, n, (SCORES.length * (RADIUS + 13)) / RADIUS);
        return (
          <g key={i}>
            <line className="radar-ring" x2={end.x} y2={end.y} />
            <text x={name.x} y={name.y}>
              {i + 1}
            </text>
          </g>
        );
      })}
      {series.map(({ id, values }) => {
        const { d, whole } = outline(values);
        return (
          <g key={id} className={`radar-${id}`} data-radar-series={id}>
            <path d={d} data-whole={whole} />
            {values.map((v, i) => {
              if (v === null) return null;
              const p = spot(i, n, v);
              return <circle key={i} cx={p.x} cy={p.y} r={id === 'now' ? 4 : 3} />;
            })}
          </g>
        );
      })}
    </svg>
  );
}
