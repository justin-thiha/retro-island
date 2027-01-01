import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHASES } from '../retro/types';
import { BAR_COPY, CONSOLE_COPY } from './copy';

const spec = JSON.parse(readFileSync(join(import.meta.dirname, '../../art/facilitator/spec.json'), 'utf8'));
const bar = spec.layouts.commandBar;
const C = BAR_COPY;

describe('command bar copy matches art/facilitator/spec.json', () => {
  const pairs: [string, unknown, unknown][] = [
    ['strip.phase', bar.stripCopy.phase, C.strip.phase],
    ['strip.timer', bar.stripCopy.timer, [C.strip.pause, C.strip.extend]],
    ['strip.next', bar.stripCopy.next, C.strip.next],
    ['strip.more', bar.stripCopy.more, C.strip.more],
    ['strip.less', bar.stripCopy.less, C.strip.less],
    ['drawer.sayHeading', bar.drawerCopy.sayHeading, C.drawer.sayHeading],
    ['drawer.handsHeading', bar.drawerCopy.handsHeading, C.drawer.handsHeading],
    ['drawer.roomHeading', bar.drawerCopy.roomHeading, C.drawer.roomHeading],
    ['toast.ready', bar.toast.ready, C.toast.ready],
    ['toast.readyButton', bar.toast.readyButton, C.toast.readyButton],
    ['pill', bar.pillCopy, C.pill],
    ['pickChooser', spec.phases.vote.primary.closedPick.chooser, C.pickChooser],
    ['people.menu', spec.roomTools.people.menu, C.tools.peopleMenu],
    ...Object.entries(C.tools)
      .filter(([k]) => k !== 'peopleMenu')
      .map(([k, v]): [string, unknown, unknown] => [`roomTools.${k}.label`, spec.roomTools[k]?.label, v]),
    ['roomTools.reopen.line', spec.roomTools.reopen?.line, C.toolLines.reopen],
    ['roomTools.downloadNotes.draftLine', spec.roomTools.downloadNotes.draftLine, C.toolLines.downloadDraft],
    ...Object.entries(C.irreversible).map(([k, v]): [string, unknown, unknown] => [`irreversible.${k}`, spec.irreversible[k], v]),
    ...Object.entries(C.confirm).flatMap(([k, c]) =>
      Object.entries(c).map(([f, v]): [string, unknown, unknown] => [`confirm.${k}.${f}`, spec.confirm[k]?.[f], v]),
    ),
    ...PHASES.map((p): [string, unknown, unknown] => [`phases.${p}.label`, spec.phases[p].label, C.phases[p]]),
  ];

  it.each(pairs)('%s', (_, want, got) => {
    expect(got).toEqual(want);
  });

  it('covers every room tool in the More list', () => {
    for (const key of spec.more) expect(Object.keys(C.tools)).toContain(key);
  });
});

describe('console copy matches art/facilitator/spec.json', () => {
  const con = spec.layouts.console;
  const K = CONSOLE_COPY;
  const pairs: [string, unknown, unknown][] = [
    ['chrome', con.chrome, K.chrome],
    ['agenda.heading', con.agendaColumn.heading, K.agenda.heading],
    ['agenda.over', con.agendaColumn.over, K.agenda.over],
    ['agenda.under', con.agendaColumn.under, K.agenda.under],
    ['agenda.onTime', con.agendaColumn.onTime, K.agenda.onTime],
    ['agenda.islandThumb', con.agendaColumn.islandThumb, K.agenda.islandThumb],
    ['stepOf', con.runSheetColumn.stepOf, K.stepOf],
    ['timer', con.runSheetColumn.timer, K.timer],
    ['next', con.runSheetColumn.next.label, BAR_COPY.strip.next],
    ['room', con.roomCopy, K.room],
    ['feed', con.feed.lines, K.feed],
    ['gather', spec.roomTools.gather.consoleLabel, K.gather],
    ...PHASES.map((p): [string, unknown, unknown] => [`phases.${p}.stop`, spec.phases[p].stop, K.stops[p]]),
  ];

  it.each(pairs)('%s', (_, want, got) => {
    expect(got).toEqual(want);
  });
});
