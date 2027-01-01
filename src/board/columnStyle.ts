import type { CSSProperties } from 'react';
import { columnOf, type ColumnId, type Format } from '../retro/formats';
import { COLUMN_LOOK } from '../world/look/palette';

/** The board's colours for a column, as the variables its stylesheets read: `--col`, and `--shade` for the edge under it. */
export function columnStyle(format: Format, id: ColumnId): CSSProperties {
  const { board, shade } = COLUMN_LOOK[columnOf(format, id).colour];
  return { '--col': board, '--shade': shade } as CSSProperties;
}
