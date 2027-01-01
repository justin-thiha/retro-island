/** Collapses every run of whitespace, newlines included, so an exported field stays on one line. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
