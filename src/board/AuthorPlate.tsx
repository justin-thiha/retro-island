import { PALETTE_NAMES, type Colour } from '../net/protocol';
import type { Author } from '../retro/types';
import { plateInk } from './plate';

/** Two players can share initials, so the spoken label names the colour too (WCAG 1.4.1). */
export function AuthorPlate({ author }: { author: Author }) {
  const colourName = PALETTE_NAMES[author.colour as Colour] ?? author.colour;
  return (
    <span className="author-plate" data-author-plate={author.initials} style={{ background: author.colour, color: plateInk(author.colour) }}>
      <span aria-hidden="true">{author.initials}</span>
      <span className="sr-only">
        Written by {author.initials}, {colourName}
      </span>
    </span>
  );
}
