// What `phone-board` measures inside the page (T115). `auditPage`, `fieldAboveKeyboard` and `fakeKeyboard` run in the
// browser, so each must stand alone. `groupProblems` turns a run's problems into one line per offender.

/**
 * Lists everything on the screen that a thumb cannot use: a page or a part of it cut off sideways, a control under
 * `min` px, off the screen, under another control or under a safe-area inset, and a field iOS would zoom to.
 *
 * A control's size is what a finger can hit, not its box: from its middle, the audit walks out in four directions for
 * as long as `elementFromPoint` still answers with that control, so an `::after` or a label that enlarges it counts
 * and a neighbour on top of it takes away. Each control is first scrolled clear, in the regions a player can scroll.
 * Nothing else is scrolled, so a control in a cut-off corner is reported, and every region is put back.
 */
export function auditPage({ width, min, insets = null, scope = null }) {
  const problems = [];
  const controls = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"]';
  const label = (el) => {
    const data = [...el.attributes].filter((a) => a.name.startsWith('data-')).slice(0, 2);
    const mark = data.map((a) => (/^[a-z-]{1,20}$|^\d$/.test(a.value) ? `[${a.name}="${a.value}"]` : `[${a.name}]`)).join('');
    const kind = el.name ? `[name="${el.name}"]` : el.classList[0] ? `.${el.classList[0]}` : '';
    const field = el.closest('label')?.textContent.trim().slice(0, 24) ?? '';
    const text = (el.getAttribute('aria-label') ?? (el.matches('input, select, textarea') ? field : el.textContent)).trim().replace(/\s+/g, ' ').slice(0, 44);
    return { key: `${el.localName}${mark || kind || ` "${text}"`}`, text };
  };
  const report = (check, el, detail, size = null) => problems.push({ check, ...(el ? label(el) : { key: 'page', text: '' }), detail, size });
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  const scrolls = (el, axis) => /auto|scroll/.test(getComputedStyle(el)[`overflow${axis}`]);
  const parents = (el) => {
    const out = [];
    for (let p = el.parentElement; p; p = p.parentElement) out.push(p);
    return out;
  };

  // Sideways. A phone page wider than its screen zooms out, which widens innerWidth too, so both are held to `width`.
  const doc = document.documentElement;
  if (innerWidth !== width || doc.scrollWidth > innerWidth) report('scrolls sideways', null, `scrollWidth ${doc.scrollWidth}, innerWidth ${innerWidth}, screen ${width}`);
  const textBox = (el) => {
    // A field scrolls its own text.
    if (el.matches('input, select, textarea, option')) return null;
    const range = document.createRange();
    const boxes = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()).map((n) => (range.selectNodeContents(n), range.getBoundingClientRect()));
    return boxes.length ? { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)) } : null;
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (el instanceof SVGElement || el.closest('[aria-hidden="true"], .sr-only') || !seen(el)) continue;
    const box = el.matches(controls) ? el.getBoundingClientRect() : textBox(el);
    if (!box) continue;
    for (const p of [el, ...parents(el)]) {
      if (p === el && el.matches(controls) && !textBox(el)) continue;
      if (p !== doc && p !== document.body && scrolls(p, 'X')) break;
      const edge = p === doc ? { left: 0, right: width } : p.getBoundingClientRect();
      const clips = p === doc || /hidden|clip/.test(getComputedStyle(p).overflowX);
      const content = p === el ? textBox(el) : box;
      const cut = clips && content ? Math.max(edge.left - content.left, content.right - edge.right) : 0;
      if (cut <= 1) continue;
      report('cut off sideways', el, `${Math.round(cut)} px past ${p === doc ? 'the screen' : `.${p.classList[0] ?? p.localName}`}`);
      break;
    }
  }

  // A screen laid over the whole board, as setup is, is all there is to tap. The board itself is one, with the command bar beside it.
  const corners = [[0.5, 0.5], [0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]].map(([x, y]) => document.elementFromPoint(innerWidth * x, innerHeight * y));
  const layer = [corners[0], ...parents(corners[0])].findLast((el) => getComputedStyle(el).position === 'fixed' && corners.every((c) => el.contains(c)));
  const root = scope ? document.querySelector(scope) : layer && !layer.matches('[data-board]') ? layer : document.body;
  if (!root) return [...problems, { check: 'missing', key: scope, text: '', detail: 'not on the page', size: null }];
  const list = [...root.querySelectorAll(controls)].filter(seen);

  // Overlaps, in one position. Only controls that scroll together can overlap for good. A control wholly inside
  // another is a small button on a large one, and the size check below says whether both keep room for a thumb.
  const pinned = (el) => [el, ...parents(el)].find((p) => /fixed|sticky/.test(getComputedStyle(p).position)) ?? null;
  const frame = (el) => parents(el).find((p) => scrolls(p, 'Y')) ?? null;
  const placed = list.map((el) => ({ el, r: el.getBoundingClientRect(), pin: pinned(el), frame: frame(el) }));
  const holds = (a, b) => a.left <= b.left + 1 && a.right >= b.right - 1 && a.top <= b.top + 1 && a.bottom >= b.bottom - 1;
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) {
      if (a.pin !== b.pin || a.frame !== b.frame || a.el.contains(b.el) || b.el.contains(a.el) || holds(a.r, b.r) || holds(b.r, a.r)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 1 && h > 1) report('overlaps', a.el, `${Math.round(w)} by ${Math.round(h)} px under or over ${label(b.el).key}`);
    }
  });

  const owns = (el, x, y) => {
    const hit = document.elementFromPoint(x, y);
    if (!hit) return false;
    if (hit === el || (el.contains(hit) && hit.closest(controls) === el)) return true;
    // A label only focuses a select, which does not open it.
    return !el.matches('select') && hit.closest(controls) === null && hit.closest('label')?.control === el;
  };
  const walk = (el, x, y) => {
    if (!owns(el, x, y)) return [0, 0];
    const reach = (dx, dy) => {
      let n = 0;
      while (n < 60 && owns(el, x + dx * (n + 0.5), y + dy * (n + 0.5))) n += 0.5;
      return n;
    };
    return [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)];
  };
  const moved = new Map();
  /** Scrolls the control to the middle of every region it scrolls in, and `at` of the way down the outermost, inside the insets. Returns the height of the least room it has. */
  const bring = (el, at) => {
    let room = innerHeight;
    const regions = parents(el).filter((p) => (scrolls(p, 'Y') && p.scrollHeight > p.clientHeight) || (scrolls(p, 'X') && p.scrollWidth > p.clientWidth));
    for (const p of regions) {
      if (!moved.has(p)) moved.set(p, [p.scrollLeft, p.scrollTop]);
      const [r, b] = [el.getBoundingClientRect(), p.getBoundingClientRect()];
      const top = Math.max(b.top, insets?.top ?? 0);
      const free = Math.min(b.bottom, innerHeight - (insets?.bottom ?? 0)) - top;
      room = Math.min(room, free);
      p.scrollTo({ left: p.scrollLeft + (r.left + r.right - b.left - b.right) / 2, top: p.scrollTop + r.top - top - (free - r.height) * (p === regions.at(-1) ? at : 0.5), behavior: 'instant' });
    }
    return room;
  };
  for (const el of list) {
    if (insets) {
      const room = bring(el, 0.5);
      const r = el.getBoundingClientRect();
      const under = [
        ['top', insets.top - r.top],
        ['right', r.right - (innerWidth - insets.right)],
        ['bottom', r.bottom - (innerHeight - insets.bottom)],
        ['left', insets.left - r.left],
      ].filter(([side, by]) => insets[side] > 0 && by > 0.5 && (/left|right/.test(side) || r.height <= room));
      if (under.length) report('under a safe-area inset', el, under.map(([side, by]) => `${Math.round(by)} px under the ${side}`).join(', '));
      continue;
    }
    // A pinned tray may cover the middle of the region, so a control gets five places to be tapped in.
    let best = [0, 0];
    let r;
    for (const at of [0.5, 0.1, 0.9, 0.3, 0.7]) {
      bring(el, at);
      r = el.getBoundingClientRect();
      for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.2], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]]) {
        const size = walk(el, r.left + r.width * fx, r.top + r.height * fy);
        if (Math.min(...size) > Math.min(...best)) best = size;
        if (Math.min(...best) >= min) break;
      }
      if (Math.min(...best) >= min - 1) break;
    }
    const [w, h] = best.map((n) => (n >= 60 ? 'over 60' : Math.round(n)));
    const box = `box ${Math.round(r.width)} by ${Math.round(r.height)}`;
    if (w === 0) {
      const over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      report('cannot be tapped', el, `${box} at ${Math.round(r.left)}, ${Math.round(r.top)}, ${over ? `under ${over.localName}${over.classList[0] ? `.${over.classList[0]}` : ''}` : 'off the screen'} wherever it is scrolled to`);
    }
    // The walk stops half a pixel inside each edge.
    else if (Math.min(...best) < min - 1) report('too small', el, `${w} by ${h} px, ${box}`, best);
    const font = parseFloat(getComputedStyle(el).fontSize);
    if (el.matches('textarea, select, input:not([type="radio"], [type="checkbox"], [type="range"])') && font < 16) report('iOS zooms to it', el, `font ${font} px, under 16`);
  }
  for (const [p, [left, top]] of moved) p.scrollTo({ left, top, behavior: 'instant' });
  return problems;
}

/** An init script. `__keyboard({ height, offsetTop })` makes `visualViewport` report iOS's keyboard, which leaves the layout alone; `null` puts it away. */
export function fakeKeyboard() {
  const real = window.visualViewport;
  let open = null;
  for (const [key, pick] of [['height', (k) => k.height], ['offsetTop', (k) => k.offsetTop], ['pageTop', (k) => k.offsetTop]]) {
    const { get } = Object.getOwnPropertyDescriptor(VisualViewport.prototype, key);
    Object.defineProperty(real, key, { configurable: true, get: () => (open ? pick(open) : get.call(real)) });
  }
  window.__keyboard = (next) => {
    open = next;
    real.dispatchEvent(new Event('resize'));
    real.dispatchEvent(new Event('scroll'));
  };
}

/** The focused field and its submit button against what the keyboard leaves on the screen, or null when both are in it and uncovered. */
export function fieldAboveKeyboard({ field, submit }) {
  const top = visualViewport.offsetTop;
  const bottom = top + visualViewport.height;
  const shown = [...document.querySelectorAll(field)].find((el) => el === document.activeElement);
  if (!shown) return `the field ${field} is not focused; focus is on ${document.activeElement?.outerHTML.slice(0, 80)}`;
  const out = [];
  const inside = (el, what) => {
    const r = el.getBoundingClientRect();
    if (r.top < top - 0.5 || r.bottom > bottom + 0.5) return out.push(`the ${what} spans ${Math.round(r.top)} to ${Math.round(r.bottom)}, the screen left is ${Math.round(top)} to ${Math.round(bottom)}`);
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!el.contains(hit)) out.push(`the ${what} is covered by ${hit?.localName}.${hit?.classList[0] ?? ''}`);
  };
  inside(shown, 'field');
  if (submit) {
    let from = shown.parentElement;
    while (from && !from.querySelector(submit)) from = from.parentElement;
    const button = from?.querySelector(submit);
    if (button) inside(button, 'submit button');
    else out.push(`no ${submit} button`);
  }
  return out.length ? out.join('; ') : null;
}

/** One line per phase, check and offender, with where it was seen and its smallest size. */
export function groupProblems(problems) {
  const groups = new Map();
  for (const p of problems) {
    const id = [p.phase, p.check, p.key].join('|');
    const g = groups.get(id) ?? { phase: p.phase, check: p.check, key: p.key, text: p.text, detail: p.detail, size: p.size ?? null, worst: p.where, where: new Set(), count: 0 };
    g.count++;
    g.where.add(p.where);
    if (p.size && Math.min(...p.size) < Math.min(...g.size)) Object.assign(g, { size: p.size, worst: p.where, detail: p.detail, text: p.text });
    groups.set(id, g);
  }
  return [...groups.values()].map(({ worst, ...g }) => ({ ...g, detail: g.size && g.where.size > 1 ? `${g.detail} at its smallest, ${worst}` : g.detail, where: [...g.where] }));
}
