import { LOOK, PALETTE } from '../../../world/look/palette';

const TREES = [
  [46, 262, 0.9, PALETTE.candyPink],
  [118, 246, 0.7, PALETTE.candyMint],
  [352, 226, 0.62, PALETTE.candyPurple],
  [455, 232, 0.8, PALETTE.candyYellow],
  [505, 236, 0.6, PALETTE.candyOrange],
  [700, 226, 0.7, PALETTE.candyBlush],
  [895, 236, 0.8, PALETTE.candyTeal],
  [948, 232, 0.62, PALETTE.candyPink],
  [1060, 226, 0.7, PALETTE.candyYellow],
  [1290, 246, 0.9, PALETTE.candyLilac],
  [1362, 262, 0.75, PALETTE.candyOrange],
] as const;

const STONES = Array.from({ length: 15 }, (_, i) => {
  const x = i * 104 - 20;
  const y = 106 + (i % 2 ? 9 : -5);
  const s = i % 3 ? 1 : 0.85;
  return `M${x - 46 * s} ${y}L${x - 30 * s} ${y - 13 * s} ${x + 12 * s} ${y - 16 * s} ${x + 44 * s} ${y - 5 * s} ${x + 38 * s} ${y + 10 * s} ${x - 18 * s} ${y + 14 * s}Z`;
}).join('');

/**
 * The meadow behind the stones (art/gather/lab.html), in three pieces rather than the scene's one
 * backdrop: the sky holds to the top, the path to the foot, and the grass between grows with the cards.
 */
export function Meadow() {
  return (
    <div className="gather-meadow" aria-hidden="true">
      <svg className="gather-sky" viewBox="0 0 1400 380" preserveAspectRatio="xMidYMin slice">
        <defs>
          <linearGradient id="gather-sky" x2="0" y2="1">
            <stop stopColor={LOOK.sky.day.top} />
            <stop offset="1" stopColor={LOOK.sky.day.horizon} />
          </linearGradient>
        </defs>
        <path d="M0 0H1400V380H0Z" fill="url(#gather-sky)" />
        <path d="M0 250L200 130 340 210 520 90 700 180 880 60 1060 190 1240 110 1400 200V380H0Z" fill={PALETTE.cliff} />
        <path d="M820 100L880 60 938 102 900 94 880 112 856 92Z" fill={PALETTE.snow} />
        <path d="M0 250L240 175 480 205 760 160 1050 200 1400 165V380H0Z" fill={PALETTE.grassHigh} />
        <path d="M0 300L300 230 700 262 1100 225 1400 275V380H0Z" fill={PALETTE.grassLow} />
        {TREES.map(([x, y, s, leaves]) => (
          <g key={x} className="gather-ink" transform={`translate(${x} ${y}) scale(${s})`}>
            <path d="M-6 0L-4-34H5L7 0Z" fill={PALETTE.trunk} />
            <path d="M-32-42L-22-76 4-90 29-72 34-44 14-28-16-28Z" fill={leaves} />
            <path className="gather-shadow" d="M4-90L29-72 34-44 14-28 8-60Z" />
          </g>
        ))}
      </svg>
      <svg className="gather-grass">
        <defs>
          <pattern id="gather-grass" width="190" height="150" patternUnits="userSpaceOnUse">
            <path d="M0 0H190V150H0Z" fill={PALETTE.grassMid} />
            <path d="M0 0L80 22 46 84 0 60ZM110 70L190 52V120L132 138Z" fill={PALETTE.grassLow} />
            <path d="M80 22L190 0V52L110 70ZM0 110L46 84 92 150H0Z" fill={PALETTE.grassHigh} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#gather-grass)" />
      </svg>
      <svg className="gather-path gather-ink" viewBox="0 0 1400 130" preserveAspectRatio="xMidYMax slice">
        <path d={STONES} fill={PALETTE.path} />
      </svg>
    </div>
  );
}

export function Crystal() {
  return (
    <svg className="gather-crystal-art" viewBox="0 0 50 78" aria-hidden="true">
      <path d="M9 70L14 60H36L41 70 34 76H15Z" fill={PALETTE.rock} />
      <path d="M25 3L42 22 36 56 25 63 13 56 8 22Z" fill={PALETTE.candyPurple} />
      <path d="M25 3L30 26 25 63 13 56 8 22Z" fill={PALETTE.candyLilac} />
      <path d="M8 22L30 26 42 22" fill="none" />
    </svg>
  );
}

export function Foot() {
  return (
    <svg className="gather-foot" viewBox="0 0 300 34" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 32L14 8 60 2 240 4 288 10 298 32Z" fill={PALETTE.rock} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
