import { guessInitials } from '../retro/rules';

/** '' when the guess would not parse, so the field shows nothing rather than a value the join button refuses. */
export const suggestInitials = (name: string): string => guessInitials(name) ?? '';
