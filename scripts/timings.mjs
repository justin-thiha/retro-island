#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const logDir = new URL("docs/build-log/", root);
const tracker = readFileSync(new URL("tickets.md", root), "utf8");

const tickets = new Map();
for (const match of tracker.matchAll(/^\| (T\d\d) \| ([^|]+) \| [^|]+ \| ([\d.]+) \| (\w+) \|/gm)) {
  tickets.set(match[1], { title: match[2].trim(), estimate: Number(match[3]), cut: match[4] === "cut", hours: 0, done: false, open: null });
}

const files = existsSync(logDir) ? readdirSync(logDir).filter((name) => /^T\d\d\.tsv$/.test(name)) : [];
for (const name of files) {
  const lines = readFileSync(new URL(name, logDir), "utf8").trim().split("\n");
  const head = lines[0].split("\t");
  const col = Object.fromEntries(head.map((cell, i) => [cell, i]));
  for (const line of lines.slice(1)) {
    const row = line.split("\t");
    const ticket = tickets.get(row[col.phase]);
    const at = Date.parse(row[col.ts]);
    const kind = row[col.decision];
    if (!ticket || Number.isNaN(at)) continue;
    if (kind === "start" && ticket.open === null) ticket.open = at;
    if ((kind === "pause" || kind === "done") && ticket.open !== null) {
      ticket.hours += (at - ticket.open) / 3_600_000;
      ticket.open = null;
    }
    if (kind === "done") ticket.done = true;
  }
}

const fmt = (n) => (n === null ? "-" : n.toFixed(2));
const status = (t) => (t.cut ? "cut" : t.done ? "done" : t.open !== null ? "running" : t.hours > 0 ? "paused" : "todo");
const finished = [...tickets.values()].filter((t) => t.done);
const ratios = finished.map((t) => t.hours / t.estimate).sort((a, b) => a - b);
const median = ratios.length ? ratios[Math.floor((ratios.length - 1) / 2)] : null;

console.log("ticket\testimate_h\tactual_h\tratio\tstatus\ttitle");
for (const [id, t] of tickets) {
  const actual = t.hours > 0 ? t.hours : null;
  console.log([id, fmt(t.estimate), fmt(actual), fmt(t.done ? t.hours / t.estimate : null), status(t), t.title].join("\t"));
}

const left = [...tickets.values()].filter((t) => !t.done && !t.cut);
const leftHours = left.reduce((sum, t) => sum + Math.max(t.estimate - t.hours, 0), 0);
console.log("");
console.log(`done: ${finished.length}, median actual/estimate: ${fmt(median)}`);
console.log(`remaining estimate: ${fmt(leftHours)} h, projected at median ratio: ${fmt(median === null ? null : leftHours * median)} h`);
