import FREDOKA from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff2?inline';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Notes } from '../retro/notes';
import { Report } from './Report';
import CSS from './report.css?inline';

/** A page around the report's markup that needs nothing from the network: the room is gone by the time it is read. */
export function reportDocument(markup: string, date: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Retro notes ${date}</title>
<style>
@font-face { font-family: 'Report Fredoka'; font-weight: 600; src: url(${FREDOKA}) format('woff2'); }
@page { margin: 10mm 0; }
@page :first { margin-top: 0; }
html { background: #fff; }
body { margin: 0; }
${CSS}
</style>
</head>
<body>
${markup}
</body>
</html>
`;
}

/** The facilitator's report file: exactly what the board shows, as one HTML page. */
export function reportFile(notes: Notes): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(createElement(Report, { notes })));
  const markup = host.innerHTML;
  root.unmount();
  return reportDocument(markup, notes.date);
}
