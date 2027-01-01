// Plain words for each reason a pasted list of last retro's actions is refused.
// The setup screen shows them.

import type { PasteError } from '../retro/previous';
import { LIMITS } from '../retro/rules';

const PASTE_ERROR: { readonly [K in PasteError['kind']]: (e: Extract<PasteError, { kind: K }>) => string } = {
  'too-many': (e) => `${e.count} actions pasted. Keep it to ${LIMITS.previous}.`,
  'too-long': (e) => `Line ${e.line} is over ${LIMITS.previousLine} characters.`,
  'part-too-long': (e) => `Line ${e.line} has a part over ${LIMITS.longText} characters.`,
  'broken-carry': (e) => `Line ${e.line} should end with action or experiment, then retros waited: and a number.`,
  'no-text': (e) => `Line ${e.line} has no action before the first bar.`,
  'too-many-fields': (e) => `Line ${e.line} does not split into action | owner | due.`,
};

export function pasteError(e: PasteError): string {
  return (PASTE_ERROR[e.kind] as (e: PasteError) => string)(e);
}
