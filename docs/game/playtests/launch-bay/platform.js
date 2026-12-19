/* Launch Bay, an offline interaction study. Only reads captured InfrastructureRun events.
   The playhead is a seek into a recording. No timers advance game state or grade players. */
'use strict';
const $ = (s) => document.querySelector(s);
const screenEl = $('main'),
  canvas = $('canvas'),
  c = canvas.getContext('2d');
const hint = $('#hint'),
  slider = $('input'),
  play = $('#play'),
  jump = $('#jump');
const art = {},
  starter = { a: 2, b: 1, pods: 3, wired: true };
let design = { ...starter },
  book,
  run,
  width,
  height,
  layout,
  seek = 0,
  playing = false;
let moving,
  hover,
  focus = -1,
  routeStart = '',
  note = '',
  selected = 1,
  tickId,
  lastFrame;
const historyStack = [],
  samples = new Workshop.AnimationFrames();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const mint = '#a6ebbf',
  gold = '#ffca80',
  ice = '#a7dcff',
  red = '#ff998e',
  paper = '#eef2ed',
  ink = '#11202b';
const keys = ['a', 'b', 'pods', 'wire'];
const clamp = (v, min, max) => Math.min(max, Math.max(v, min));
const round = Math.round;
function colorCost() {
  $('#cost').textContent = run.cost.toFixed(2) + ' / ' + book.budget + ' cr';
  $('#cost').style.color = run.cost > book.budget ? red : paper;
  const used = design.a + design.b;
  $('#slots').innerHTML = Array.from(
    { length: Math.max(4, used) },
    (_, i) => '<i class="' + (i >= 4 ? 'over' : i < used ? 'used' : '') + '"></i>',
  ).join('');
  $('#undo').disabled = !historyStack.length;
}
function loaded() {
  run = book.runs[[design.a, design.b, design.pods, Number(design.wired)].join('-')];
  colorCost();
}
function storePrior(old) {
  if (keys.slice(0, 3).every((k) => design[k] === old[k]) && design.wired === old.wired) return;
  historyStack.push({ ...old });
  if (historyStack.length > 40) historyStack.shift();
}
function edit(changes, remember = true) {
  const old = design;
  design = { ...design, ...changes };
  if (remember) storePrior(old);
  playing = false;
  seek = 0;
  routeStart = '';
  note = '';
  loaded();
  render();
}
function restore() {
  const prior = historyStack.pop();
  if (prior) edit(prior, false);
}
function resize() {
  const dpr = devicePixelRatio || 1;
  const pitch = parseFloat(getComputedStyle(screenEl).getPropertyValue('--art-unit')) || 1;
  const w = screenEl.clientWidth,
    h = screenEl.clientHeight;
  const scale = Math.max(
    1,
    Math.min(round(pitch * dpr), Math.floor((w * dpr) / 319), Math.floor((h * dpr) / 669)),
  );
  const unit = scale / dpr;
  width = Workshop.alignedSpan(Math.ceil(w / unit), unit);
  height = Workshop.alignedSpan(Math.ceil(h / unit), unit);
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = width * unit + 'px';
  canvas.style.height = height * unit + 'px';
  c.imageSmoothingEnabled = false;
  const x = round(width / 2),
    small = width < 580;
  const top = round(
    (small ? 210 : height < 740 && width < 1050 ? 228 : 214) + clamp((height - 730) * 0.26, 0, 92),
  );
  const step = width >= 916 && height >= 762 ? 72 : width >= 580 ? 48 : 24;
  const depth = (step * 7) / 12;
  const gap = Math.min(step === 72 ? 156 : step === 48 ? 120 : 86, x - step * 4 - 5);
  const dx = 24;
  const offset = small ? Math.min(180, x - 55) : Math.min(288, x - 92);
  const hubY = top + (small ? 181 : 154);
  const y = hubY + round(((gap - 12) * 7) / 12) + (step === 24 ? 10 : 0);
  const lineY = top + (small ? 119 : 76);
  const queue = { x: x - offset, y: top },
    dock = { x: x + offset, y: top };
  const yardOffset = Math.min(offset + (small ? 12 : 60), x - 64);
  const yardY = top + (small ? 45 : 43);
  const from = small ? { x: x - yardOffset - 19, y: yardY + 26 } : { x: x - offset + 31, y: top + 2 };
  const to = { x: x - 20, y: hubY - 14 };
  layout = {
    x,
    top,
    small,
    step,
    depth,
    gap,
    dx,
    offset,
    hubY,
    y,
    lineY,
    queue,
    dock,
    yardOffset,
    yardY,
    from,
    to,
    hub: { x, y: hubY },
  };
  layout.seats = [0, 5, 1, 4, 2, 3].map((i) => ({
    ...ticket(i),
    slot: 0,
    ordinal: i + 1,
    control: 'parallel',
  }));
  layout.yards = [-1, 1].map((dir) => {
    const cx = x + dir * yardOffset,
      cy = yardY;
    const bins = [0, 2, 1, 5, 4, 3].map((i, index) => {
      const [bx, by] = Workshop.dockSlot(cx, cy + 143, i);
      return { x: bx, y: by, id: index + 1 };
    });
    return { cx, cy, bins };
  });
  if (book) {
    paintFloor();
    installLoom();
    render();
  }
}
function sprite(key, x, y, alpha = 1) {
  const img = art[key];
  if (!img) return;
  c.globalAlpha = alpha;
  c.drawImage(img, round(x - img.width / 2), round(y - img.height));
  c.globalAlpha = 1;
}
function rect(x, y, w, h, fill) {
  c.fillStyle = fill;
  c.fillRect(round(x), round(y), round(w), round(h));
}
function segment(a, b, color, r = 1, dash = 0, phase = 0) {
  const n = Math.max(1, Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  c.fillStyle = color;
  for (let i = 0; i <= n; i++) {
    if (dash && (i + phase) % (dash * 2) >= dash) continue;
    c.fillRect(
      round(a.x + ((b.x - a.x) * i) / n) - Math.floor(r / 2),
      round(a.y + ((b.y - a.y) * i) / n) - Math.floor(r / 2),
      r,
      r,
    );
  }
}
function line(pts, color, r = 1, dash = 0, phase = 0) {
  for (let i = 1; i < pts.length; i++) segment(pts[i - 1], pts[i], color, r, dash, phase);
}
function diamond(x, y, w, h, color, stroke, dash = 0) {
  if (color)
    for (let j = -h; j <= h; j++) {
      const n = round(w * (1 - Math.abs(j) / h));
      rect(x - n, y + j, 2 * n + 1, 1, color);
    }
  if (stroke)
    line(
      [
        { x: x - w, y },
        { x, y: y - h },
        { x: x + w, y },
        { x, y: y + h },
        { x: x - w, y },
      ],
      stroke,
      1,
      dash,
    );
}
function label(s, x, y, color = paper, size = 14, bg = true) {
  c.font = size + 'px "Super Pixel Bitmap", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const w = Math.ceil(c.measureText(s).width / 2);
  x = clamp(round(x), w + 6, width - w - 6);
  if (bg) rect(x - w - 6, y - Math.floor(size / 2) - 4, w * 2 + 12, size + 8, '#10202bf0');
  c.fillStyle = color;
  c.fillText(s, x, round(y) + 1);
}
// All sockets use pixel positions on the installed faces. The factory renderer
// accepts the corresponding deck points and raises them to the socket centre.
const slope = 14 / 24;
const copper = '#f5a95f',
  glass = '#9bcaeb',
  jade = '#5ce3bb';
let loom;
function lead(points, jacket) {
  const path = points.map((p) => ({ x: p.x, y: p.y + Workshop.socketRise }));
  return Workshop.fiber(c, art, jacket, path, true);
}
function plug(path, end, lit) {
  const p = path[end ? path.length - 1 : 0];
  const facing = Workshop.cableJackFacing(path, end);
  c.drawImage(
    art[Workshop.jackSprite(facing, lit)],
    p.x - Workshop.jackOrigin.x,
    p.y - Workshop.jackOrigin.y,
  );
}
// Route the two legs on the very same axes as the deck, including the
// temporary lead held by the player. A bend is never a screen-space line.
function elbow(a, b, dir) {
  const dx = round((b.x - a.x + (dir * (b.y - a.y)) / slope) / 2);
  const p = { x: a.x + dx, y: a.y + round(dx * dir * slope) };
  return [a, p, b].filter((p, i, l) => !i || p.x !== l[i - 1].x || p.y !== l[i - 1].y);
}
function installLoom() {
  const { x, hubY, step, from, to } = layout;
  const reflect = (p) => ({ x: 2 * x - p.x, y: p.y });
  // Turn outwards before crossing the deck, clear of the six controls.
  const left = elbow(from, to, -1);
  if (!layout.small && left.length === 3) {
    // For a narrow apron, make a dog-leg after clearing the cargo rack.
    const inset = from.x - left[1].x;
    const bridge = Math.floor((to.x - from.x + inset) * 0.41);
    left.splice(
      1,
      1,
      { x: from.x + bridge, y: from.y + round(bridge * slope) },
      { x: from.x + bridge - inset, y: from.y + round((bridge + inset) * slope) },
    );
  }
  const right = left.map(reflect);
  const host = pad('a', 0);
  const foot = { x: x - 13, y: hubY + 2 };
  const rim = host.x + (step === 72 ? 33 : step / 2);
  const tip = { x: rim, y: foot.y + round((foot.x - rim) * slope) + (step === 24 ? 10 : 0) };
  const branch = elbow(foot, tip, -1);
  loom = {
    left,
    right,
    inlet: lead(left, copper),
    outlet: lead(right, jade),
    a: lead(branch, glass),
    b: lead(branch.map(reflect), glass),
  };
}
function network(state) {
  const { x, hubY, from, to } = layout;
  const hot = keys[focus] === 'wire' || hover?.k === 'wire' || moving?.k === 'wire' || !!routeStart;
  const pulling = moving?.k === 'wire' && moving.moved;
  const on = design.wired && !pulling;
  // A plug catches the light briefly at an observed pickup or completion.
  // This is an indicator, independent of the in-flight pulse below.
  const pickup =
    !motion.matches &&
    on &&
    run.jobs.some((j) => j.attempts.some((a) => seek >= a.at && seek < a.at + 320));
  const delivered =
    !motion.matches && run.jobs.some((j) => j.done !== null && j.done <= seek && seek < j.done + 320);
  if (on) loom.inlet.install(c, hot || pickup ? '#ffdf92' : copper);
  loom.outlet.install(c, delivered ? '#bdffe4' : jade);
  loom.a.install();
  loom.b.install();
  sprite(design.wired && state.desired ? 'hubLive' : 'hub', x, hubY + 12);
  loom.a.frontPlug(c, false);
  loom.b.frontPlug(c, false);
  if (!on || hot || pickup) {
    plug(loom.left, false, true);
    plug(loom.left, true, true);
  }
  if (delivered) plug(loom.right, false, true);
  if (!on) {
    for (const p of [from, to]) {
      const chosen = layout[routeStart] === p;
      diamond(p.x, p.y - 14, 5, 3, chosen ? mint : gold, ink);
    }
  }
  // A four-millisecond pickup crosses the switch once. The switch is
  // visible wiring with no additional queue or simulated delay.
  if (on && !motion.matches) {
    for (const j of run.jobs)
      for (const a of j.attempts) {
        const t = seek - a.at;
        if (t < 0 || t > a.start - a.at + 6) continue;
        const leg = a.host === 'A' ? loom.a : loom.b;
        const first = loom.inlet.branch.length / (loom.inlet.branch.length + leg.branch.length);
        const phase = t / (a.start - a.at);
        if (phase < first) loom.inlet.pulse(c, (4 * phase) / first, false, gold);
        else leg.pulse(c, (4 * (phase - first)) / (1 - first), false, gold);
      }
  }
}
function looseEnd() {
  if (moving?.k !== 'wire' || !moving.cursor) return;
  const origin = design.wired ? (moving.end === 'from' ? 'to' : 'from') : moving.end;
  const a = layout[origin],
    b = moving.cursor;
  if (distance(a, b) < 9) return;
  const path = elbow(a, b, (b.x - a.x) * (b.y - a.y) > 0 ? 1 : -1);
  lead(path, copper).install();
  plug(path, true, true);
}
function pad(k, i) {
  const { x, y, gap, step, depth } = layout;
  const dir = k === 'a' ? -1 : 1;
  return { x: x + dir * (gap + step * i), y: y + depth * i };
}
function tab(k, n = design[k]) {
  const { x, y } = pad(k, n - 1),
    sign = k === 'a' ? -1 : 1;
  return { x: x + (sign * layout.step) / 2, y: y + layout.depth / 2 + 7 };
}
function ticket(i) {
  const n = i < 3 ? 3 - i : i - 2;
  return { x: layout.x + (i < 3 ? -1 : 1) * n * layout.dx, y: layout.lineY - (n - 1) * 14 };
}
// The steel bays use actual whole deck tiles. Only the two exposed
// faces get sidewalls. A new row removes the interior wall at its seam.
function tile(ctx, x, y, e, s, seed) {
  const key = 'tile' + ((e ? 'E' : '') + (s ? 'S' : '') || ['', '1', '2'][Math.abs(seed) % 3]);
  ctx.drawImage(art[key], x - (s ? 24 : 23), y - 14);
}
function steel(x, y, dir, last) {
  const side = layout.step / 24;
  for (let u = 0; u < side; u++)
    for (let v = 0; v < side; v++) {
      const outer = u === side - 1 && last,
        inner = v === side - 1;
      tile(
        c,
        x + dir * (u - v) * 24,
        y + (u + v - side + 1) * 14,
        dir > 0 ? outer : inner,
        dir > 0 ? inner : outer,
        u + v * 2,
      );
    }
}
// Follow the bevel on the near face with an inset runner, and bolt the
// hazard grip into the outer face. The whole striped face is draggable.
function fascia(p, dir, tint, work, handle = false, hot = false) {
  const { step: w, depth: h } = layout;
  const span = Math.min(handle ? 46 : 34, w - 4);
  for (let i = 0; i < w; i++) {
    const u = round((i + 0.5) * slope);
    const x = p.x + dir * i,
      y = p.y + h - u;
    const bar = i >= (w - span) / 2 && i < (w + span) / 2;
    if (handle) {
      rect(x, y + 1, 1, 12, '#101824');
      rect(x, y, 1, 1, hot ? paper : '#91a2ae');
      rect(x, y + 11, 1, 1, '#435261');
      if (bar) {
        for (let j = 2; j <= 10; j++)
          rect(x, y + j, 1, 1, Math.floor((i + dir * j * 0.55) / 5) % 2 ? '#18222e' : hot ? paper : tint);
      }
    } else {
      rect(x, y + 1, 1, 2, tint);
      if (bar) {
        rect(x, y + 4, 1, 6, '#0e1721');
        if ((i + 1) % 4 > 0) rect(x, y + 5, 1, 3, i < (w - span) / 2 + work * span ? mint : '#475566');
      }
    }
  }
}
function deck(k, state, at) {
  const { step: w, depth: h, small } = layout;
  const dir = k === 'a' ? -1 : 1,
    n = design[k],
    phase = state[k];
  const active = phase === 'ready',
    fault = phase === 'offline';
  const tint = !active ? (fault ? red : gold) : k === 'a' ? '#ffbd75' : '#81cefa';
  const hot = hover?.k === k || keys[focus] === k || moving?.k === k;
  const letter = k.toUpperCase();
  const current = run.pods.filter((p) => p.host === letter && p.at <= at && at < p.end);
  const head = pad(k, 0);
  for (let i = n; i < 4; i++) {
    const { x, y } = pad(k, i);
    const show = moving?.k === k || (moving?.k === 'move' && moving.host !== k);
    if (i > n && moving?.k !== k) continue;
    diamond(x, y, w - 2, h - 1, show ? '#233c48a0' : '#17283480', show ? mint : '#6a8191', 4);
    rect(x - 5, y - 1, 11, 2, show ? mint : '#91aab5');
    rect(x - 1, y - 5, 2, 11, show ? mint : '#91aab5');
  }
  for (let i = 0; i < n; i++) {
    const p = pad(k, i),
      { x, y } = p;
    steel(x, y, dir, i === n - 1);
    const item = current.find((p) => p.slot === i);
    const job =
      item && run.jobs.find((j) => j.attempts.some((a) => a.pod === item.id && a.at <= at && a.end > at));
    const task = job?.attempts.find((a) => a.pod === item.id);
    const u = task ? clamp((at - task.start) / (task.due - task.start), 0, 1) : 0;
    const ready = item && (!seek || (item.ready !== null && at >= item.ready));
    const large = w >= 48;
    if (w === 72) sprite('mount', x, y + 27);
    if (!item || !active) {
      if (large) sprite(active ? 'socketOn' : 'socket', x, y + (w === 72 ? 6 : 11));
      sprite(fault ? 'rackFault' : active ? 'rackEmpty' : 'rackBoot', x, y + (large ? 0 : 7));
    } else if (large) {
      const f = clamp(1 + Math.floor((at - item.at) / 200), 1, 5);
      sprite(ready ? 'pod' : 'podBoot' + f, x, y + (w === 72 ? 9 : 15));
    } else {
      const frame = task && !motion.matches ? Math.floor(at / 96) % 9 : 0;
      sprite(ready ? 'blade' + frame : 'rackBoot', x, y + 7);
    }
    fascia(p, -dir, tint, u);
    if (i === n - 1) fascia(p, dir, tint, 0, true, hot);
    if (task) {
      const chosen = job.id === selected;
      const py = y - (w === 72 ? 50 : large ? 42 : 29);
      label('F' + job.id, x, py, chosen ? gold : paper, small ? 10 : 12, false);
      if (chosen) diamond(x, py + 7, 4, 2, gold);
    }
  }
  const name = !active ? (fault ? 'offline' : 'booting') : n + (n === 1 ? ' slot' : ' slots');
  label(
    letter + ' · ' + name,
    head.x,
    head.y + h + (small ? 27 : layout.step === 48 ? 24 : 32),
    tint,
    small ? 12 : 15,
  );
}
// The three workstations share a steel deck. Only the cantilevered bays are billable.
let floor;
function paintFloor() {
  const { x, top, offset, small, y } = layout;
  floor = document.createElement('canvas');
  floor.width = width;
  floor.height = height;
  const ctx = floor.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = ctx.createPattern(art.sky, 'repeat');
  ctx.fillRect(0, 0, width, height);
  if (width >= 1180 && height > 740) {
    ctx.globalAlpha = 0.84;
    ctx.drawImage(art.moon, width - 202, 81);
    ctx.globalAlpha = 1;
  }
  // Native isometric steel. Build the outline by joining tiles along the same pitch.
  const tiles = new Set();
  const viewer = lens();
  const maxR = Math.ceil((offset + 360) / 24);
  for (let i = -maxR; i <= maxR; i++)
    for (let j = -maxR; j <= maxR; j++) {
      const u = 24 * (i - j),
        v = 14 * (i + j),
        uu = Math.abs(u);
      const apron = layout.yardOffset + 45;
      const bosses = Math.min(uu, Math.abs(uu - offset));
      const base =
        v <= 70 &&
        v >= -42 &&
        uu <= apron &&
        (v >= -13 || bosses + -v / slope <= 114) &&
        uu + Math.abs(v - 40) / slope <= apron + 62;
      const neck =
        v >= 0 && v <= layout.hubY - top + 8 && uu <= Math.max(small ? 72 : 96, offset + 38 - v / slope);
      const tail =
        v >= 110 &&
        v <= y - top - 14 &&
        Math.abs(uu - (v - (layout.hubY - top)) / slope) <= (small ? 39 : 74);
      const phone =
        small &&
        v >= 24 &&
        v <= 160 &&
        uu <= Math.min(x - 22, layout.yardOffset + 40, Math.floor((layout.hubY - top - v) / slope) + 83);
      const stand =
        v >= layout.hubY - top &&
        v <= viewer.y - top + round(viewer.h / 2) - 2 &&
        (uu < 30 || (v > viewer.y - top - 15 && uu < viewer.w / 2 - 2));
      if (base || neck || tail || phone || stand) tiles.add(i + ',' + j);
    }
  for (const key of tiles) {
    const [i, j] = key.split(',').map(Number);
    tile(
      ctx,
      x + 24 * (i - j),
      top + 14 * (i + j),
      !tiles.has(i + 1 + ',' + j),
      !tiles.has(i + ',' + (j + 1)),
      i + j * 2,
    );
  }
}
// One contact sheet. Render the same source frame before and after a retry.
// Its developing scan line reflects service progress and never advances the run.
function lens() {
  const { x, y, small, step } = layout;
  const compact = step < 72;
  return {
    x,
    y: small
      ? Math.min(y + 115, height - 163)
      : Math.min(y + (compact ? 103 : 89), height - (compact ? 179 : 202)),
    compact,
    w: compact ? 154 : 210,
    h: compact ? 58 : 76,
  };
}
function drawFilm(job) {
  const s = lens(),
    { x, y, w, h } = s;
  const active = job.attempts.find((t) => t.at <= seek && t.end > seek);
  const retries = job.attempts.filter((t) => t.result === 'retry' && t.end <= seek);
  const ready = job.done !== null && job.done <= seek;
  const progress = ready
    ? 1
    : active
      ? clamp((seek - active.start) / (active.due - active.start), 0, 1)
      : 0;
  const reel = job.id;
  const source = retries.length && !progress ? red : progress === 1 ? mint : ice;

  const text = ready
    ? 'Ready'
    : active
      ? active.host + ' · Pod ' + active.pod
      : seek < book.arrival
        ? 'Source'
        : retries.length
          ? 'Retry'
          : 'Queued';
  const key = s.compact ? 'compact' : 'viewer';
  const span = s.compact ? 80 : 120,
    tall = s.compact ? 38 : 56;
  const l = x - span / 2,
    t = y - tall / 2;
  c.drawImage(art[key], x - w / 2, t - 21);
  const phase = motion.matches ? 0 : Math.floor(progress * 54) % 6;
  if (phase) {
    const spool = art[key + phase];
    for (const dir of [-1, 1]) {
      const u = x + dir * (span / 2 + 8 + spool.width / 2);
      c.drawImage(spool, u - spool.width / 2, y - 3 - spool.height / 2);
    }
  }
  const rX = x + round((reel - 3) * 5);
  const rY = y + (s.compact ? 11 : 9);
  const side = reel % 2 === 0 ? -1 : 1;
  const frame = (negative) => {
    rect(l, t, span, tall, negative ? '#193652' : '#081323');
    for (let i = 0; i < 58; i++) {
      const px = l + ((i * 47 + reel * 39) % span),
        py = t + (((i + reel * 2) ** 2 * 17 + i * 7) % tall);
      rect(px, py, i % 9 === 0 ? 2 : 1, 1, negative ? '#67889e' : '#cbe0e7');
    }
    if (negative) {
      for (let i = 0; i < span; i += 13) rect(l + i, t, 1, tall, '#284762');
      for (let j = 0; j < tall; j += 13) rect(l, t + j, span, 1, '#284762');
    }
    const planet = x + side * round(span * 0.28);
    for (let k = -9; k <= 9; k++) {
      const m = round(Math.sqrt(81 - k * k));
      rect(planet - m, y - 9 + k, 2 * m + 1, 1, negative ? '#40637d' : k < 1 ? '#e2d9c4' : '#beb6ad');
      if (m > 3) rect(planet - m, y - 9 + k, m - 2, 1, negative ? '#274561' : '#535b73');
    }
    for (let i = 0; i < span; i++) {
      const d = i / span;
      const ground = round(6 + 8 * Math.sin(d * 3.14 + side * 0.6) + (reel - 3) / 3);
      rect(l + i, t + tall - ground, 1, ground, negative ? '#355672' : '#275072');
      rect(l + i, t + tall - ground, 1, 2, negative ? '#567991' : '#7cdbe1');
    }
    if (!negative) {
      for (let i = 0; i < 14; i++) {
        const a = round((14 - i) / 4);
        rect(rX - a, rY - 2 + i, 1 + 2 * a, 1, i > 7 ? '#e0784b' : '#ffda81');
      }
    }
    sprite(negative ? 'rocketGhost' : 'rocketBuilt', rX, rY, negative ? 0.95 : 1);
  };
  c.save();
  c.beginPath();
  c.rect(l, t, span, tall);
  c.clip();
  frame(true);
  if (progress > 0) {
    c.beginPath();
    c.rect(l, t, round(span * progress), tall);
    c.clip();
    frame(false);
    if (progress < 1) rect(l + span * progress - 2, t, 2, tall, mint);
  }
  c.restore();
  const trace = (retries.length ? 'A × → ' : '') + (ready ? job.attempts.at(-1).host + ' ✓' : text);
  label('Film 0' + reel + '   ' + trace, x, y + h / 2 + 17, source, layout.small ? 11 : 13);
}

// A carton's slot and the matching reel cradle share a stable order ID.
// Empty seats are visible even when the work is out on a host.
function stock(yard, input, items) {
  const { cx, cy, bins } = yard;
  Workshop.dock(c, cx, cy + 143, 6);
  for (const p of bins) {
    const j = run.jobs[p.id - 1],
      occupied = items.includes(j);
    const here = occupied || (input && seek < j.at);
    const retry = input && here && j.attempts.some((a) => a.result === 'retry' && a.end <= seek);
    if (p.id === selected || retry) diamond(p.x, p.y, 18, 10, null, retry ? red : gold);
    if (input && here) Workshop.box(c, p.x, p.y + 7, j.id, retry ? 2 : 1);
    if (!input) sprite(here ? 'film' : 'cradle', p.x, p.y + 7);
  }
}
function monitor() {
  const { x, top, small, queue, dock: receiver, yards, lineY } = layout;
  const at = Math.min(seek, book.duration - 0.001);
  const state = run.states.findLast((s) => s.at <= at);
  const done = run.jobs.filter((j) => j.done !== null && j.done <= seek);
  const awaiting = run.jobs.filter(
    (j) => j.at <= seek && !done.includes(j) && !j.attempts.some((t) => t.at <= at && at < t.end),
  );
  for (const px of [queue.x, receiver.x, x])
    sprite(small ? 'mount' : 'plinth', px, top + (small ? 24 : 41));
  sprite('rabbit', queue.x, top + 4);
  sprite('kube', x, top + 6);
  sprite('crane', receiver.x, top + 3);
  label('RabbitMQ', queue.x, top - 116, gold, small ? 12 : 15);
  label('Kubernetes', x, top - 116, ice, small ? 12 : 15);
  label('Launch dock', receiver.x, top - 116, mint, small ? 12 : 15);
  stock(yards[0], true, awaiting);
  stock(yards[1], false, done);
  const msg = seek < book.arrival ? '6 orders' : awaiting.length + ' queued';
  const complete = done.length + ' / 6 ready';
  const labelY = small ? top : top + 96;
  label(msg, yards[0].cx, labelY, paper, small ? 11 : 14);
  label(complete, yards[1].cx, labelY, mint, small ? 11 : 14);
  const hot = keys[focus] === 'pods' || moving?.k === 'pods' || hover?.k === 'pods';
  const ready = run.pods.filter((p) => p.ready !== null && p.ready <= at && at < p.end).length;
  Workshop.paintPodPanel(c, layout.seats, [design.pods - 1], { ...state, ready });
  const stacked = small && width < 370;
  if (stacked) label('FFmpeg', x, top + 32, ice, 11);
  label(
    (stacked ? '' : 'FFmpeg · ') + design.pods + (design.pods === 1 ? ' Pod' : ' Pods'),
    x,
    top + (stacked ? 49 : small ? 36 : 23),
    hot ? paper : ice,
    small ? 12 : 14,
  );
  if (state.pending && !small) label(state.pending + ' pending', x, lineY + 30, gold, 12);
  else if (!small && (hot || !seek)) label('Drag to set Pods', x, lineY + 30, ice, 12);
  deck('a', state, at);
  deck('b', state, at);
  network(state);
  if (moving?.k === 'move' && moving.cursor) {
    const { x, y } = moving.cursor;
    steel(x, y, moving.host === 'a' ? -1 : 1, true);
    sprite(layout.step === 72 ? 'mount' : 'rackEmpty', x, y + (layout.step === 72 ? 26 : 6));
    label('1 GPU', x, y - 30, mint, 12);
  }
  if (seek >= book.cut[0] && run.retries > 0 && !small) {
    const returned = awaiting.filter((j) => j.attempts.some((a) => a.result === 'retry' && a.end <= seek));
    if (returned.length)
      label('↺ ' + returned.map((j) => 'F' + j.id).join('  '), yards[0].cx, top + 118, red, 13);
  }
  drawFilm(run.jobs[selected - 1]);
  looseEnd();
  return { state, done, awaiting };
}
function caption({ state, done, awaiting }) {
  if (note) return note;
  if (routeStart) return 'Tap the other copper socket to reconnect.';
  if (moving?.k === 'wire')
    return design.wired ? 'Release the plug to disconnect RabbitMQ.' : 'Drag to the other copper socket.';
  if (hover?.k === 'wire' || focus === 3)
    return design.wired
      ? 'Tap the copper cable to unplug RabbitMQ.'
      : 'Drag between the copper sockets to reconnect.';
  if (moving?.k === 'move') return 'Drop this bay on the other host to move its capacity.';
  if (seek === book.duration) {
    if (run.pass) {
      const spare = run.states[0].pending;
      return (
        '6 ready in ' +
        (run.last / 1000).toFixed(3) +
        ' s. ' +
        (spare
          ? spare + (spare === 1 ? ' Pod waited' : ' Pods waited') + ' for space.'
          : run.retries + ' retried.')
      );
    }
    if (run.cost > book.budget) return 'Over budget. Pull a striped edge inward to give back a bay.';
    if (!design.wired) return 'No pickup. Link the two copper sockets.';
    if (!design.pods) return 'No workers. Stamp a Pod at the blue tower.';
    if (done.length === 5 && awaiting.length === 1)
      return 'Film ' + awaiting[0].id + ' waited. Each new Pod needs 1 s to start and 4.5 s to render.';
    return (
      done.length + '/6 ready. ' + run.retries + ' interrupted on A. ' + awaiting.length + ' still queued.'
    );
  }
  if (seek > 0) {
    if (!design.wired) return 'No pickup. Connect the copper sockets.';
    if (!design.pods) return 'The queue has no workers.';
    if (state.a !== 'ready' && seek < 6100) return run.retries + ' back in the queue. Watch B take over.';
    if (done.length === 6) return 'All six films are at the launch dock.';
    if (state.a === 'starting') return 'A is booting. Only B can render before launch.';
    if (seek >= book.arrival) {
      const job = run.jobs[selected - 1];
      const active = job.attempts.find((t) => t.at <= seek && seek < t.end);
      if (active && job.attempts[0] !== active)
        return 'Film ' + job.id + ' is rendering again on ' + active.host + '.';
      if (state.pending)
        return state.pending + (state.pending === 1 ? ' Pod needs' : ' Pods need') + ' a free GPU bay.';
      if (awaiting.length) return 'Pick a carton to follow its film.';
      return 'Select a worker to follow its film.';
    }
    return 'Starting the workers. Six orders arrive at 1 s.';
  }
  if (run.cost > book.budget) return 'Too much steel. Each GPU bay costs 1.36 cr.';
  if (!design.wired) return 'Link the copper sockets to subscribe the workers.';
  if (!design.pods) return 'Drag across the empty sockets to request FFmpeg Pods.';
  if (state.pending) return state.pending + ' pending. Each Pod needs a free bay.';
  if (moving?.k === 'pods' || focus === 2) return 'One stamp requests one Pod running an FFmpeg container.';
  if (hover?.k === 'pods') return 'One Pod per film. 1 s to start, then 4.5 s to render.';
  if (hover?.k === 'move') return 'Drag a bay to the opposite host to move it.';
  if (focus === 0 || focus === 1)
    return 'Host ' + keys[focus].toUpperCase() + ' · Use + or − to resize. Arrows change tools.';
  return 'Pull a striped edge to resize. Drag a bay across to move it.';
}
function render() {
  c.drawImage(floor, 0, 0);
  const data = monitor();
  const message = caption(data);
  if (hint.textContent !== message) hint.textContent = message;
  hint.dataset.finish = seek === book.duration ? (run.pass ? 'win' : 'miss') : '';
  play.textContent = playing ? 'Ⅱ Pause' : seek === book.duration ? '↻ Retry' : seek ? '▶ Play' : '▶ Run';
  jump.textContent = seek < book.cut[0] ? '5 s ▶' : seek < book.duration ? 'Finish' : '↶ 5 s';
  slider.value = round(seek);
  $('#time').textContent = (seek / 1000).toFixed(2) + ' s';
}
function setTime(value) {
  playing = false;
  note = '';
  routeStart = '';
  seek = clamp(value, 0, book.duration);
  render();
}
function advance(ts) {
  if (!playing) return;
  const t = samples.sample(ts);
  if (t !== undefined) {
    if (lastFrame !== undefined) seek = Math.min(book.duration, seek + t - lastFrame);
    lastFrame = t;
    if (seek >= book.duration) playing = false;
    render();
  }
  if (playing) tickId = requestAnimationFrame(advance);
}
function toggle() {
  cancelAnimationFrame(tickId);
  if (seek === book.duration) seek = 0;
  playing = !playing;
  lastFrame = undefined;
  routeStart = '';
  note = '';
  if (playing) tickId = requestAnimationFrame(advance);
  render();
}
function point(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: round(((e.clientX - r.left) * width) / r.width),
    y: round(((e.clientY - r.top) * height) / r.height),
  };
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Use the same snap cells for tapping and dropping, including the
// worker housing above each bay. Only visible steel accepts a drop.
function overBay(p, k, i, tolerance = 0) {
  const q = pad(k, i);
  const { step, depth } = layout;
  const dx = Math.abs(p.x - q.x);
  const dy = p.y - q.y;
  return (
    dx / (step + tolerance) + Math.abs(dy) / (depth + tolerance) <= 1.02 ||
    (i < design[k] &&
      dx <= Math.min(step / 2 - 1, 25) + tolerance &&
      dy <= 0 &&
      dy >= -(step === 24 ? 21 : 37) - tolerance)
  );
}
function canDrop(p, k) {
  for (let i = 0; i <= design[k] && i < 4; i++) if (overBay(p, k, i, 8)) return true;
  return false;
}
function hit(p) {
  for (const end of ['from', 'to']) if (distance(p, layout[end]) < 20) return { k: 'wire', end };
  const { x, top, step } = layout;
  if (design.wired) {
    // Match the installed optical core, including the sag between clamps.
    for (const point of loom.inlet.branch)
      if (Math.abs(p.x - point.x) <= 5 && Math.abs(p.y - point.y) <= 5)
        return { k: 'wire', end: distance(p, layout.from) < distance(p, layout.to) ? 'from' : 'to' };
  }
  let idx = 0;
  for (let i = 1; i < 6; i++) if (distance(ticket(i), p) < distance(ticket(idx), p)) idx = i;
  if (distance(p, ticket(idx)) < 22) return { k: 'pods', i: idx + 1 };
  for (const k of ['a', 'b']) {
    if (distance(tab(k), p) < (step === 24 ? 13 : 22)) return { k };
    for (let i = 0; i < design[k]; i++) if (overBay(p, k, i)) return { k: 'move', host: k, i };
    if (design[k] < 4 && overBay(p, k, design[k])) return { k, i: design[k] + 1 };
  }
  if (!ticketAt(p) && Math.abs(p.x - x) < 50 && p.y > top - 85 && p.y <= top + 41)
    return { k: 'pods', i: Math.min(6, design.pods + 1) };
  return null;
}
function ticketAt(p) {
  let found = 0,
    min = 17;
  for (const yard of layout.yards)
    for (const b of yard.bins) {
      const r = Math.hypot(p.x - b.x, (p.y - b.y + 5) * 1.25);
      if (r < min) {
        found = b.id;
        min = r;
      }
    }
  return found;
}
function inspectTicket(id) {
  if (!id) return;
  playing = false;
  selected = id;
  const job = run.jobs[id - 1];
  const attempts = job.attempts.filter((t) => t.at <= seek);
  const list = attempts.map(
    (t) => t.host + ' · Pod ' + t.pod + (t.end <= seek && t.result === 'retry' ? ' ×' : ''),
  );
  note =
    'Film ' +
    id +
    '  /  ' +
    [
      ...list,
      job.done && job.done <= seek
        ? 'Ready ' + (job.done / 1000).toFixed(3) + ' s'
        : !seek
          ? '4.5 s of FFmpeg work'
          : job.at > seek
            ? 'Due at 1 s'
            : attempts.some((t) => t.end > seek)
              ? 'Rendering'
              : 'Queued',
    ].join(' → ');
  render();
}
canvas.addEventListener('pointerdown', (e) => {
  if (!book || moving) return;
  const p = point(e),
    t = hit(p);
  focus = -1;
  note = '';
  const v = lens();
  if (Math.abs(p.x - v.x) <= v.w / 2 && Math.abs(p.y - v.y) <= v.h / 2 + 7) {
    selected = ((selected + (p.x < v.x ? 4 : 6)) % 6) + 1;
    render();
    return;
  }
  if (!t) {
    routeStart = '';
    const id = ticketAt(p);
    if (id) inspectTicket(id);
    else render();
    return;
  }
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  moving = { ...t, anchor: p, old: { ...design }, moved: false };
  canvas.style.cursor = 'grabbing';
  render();
});
canvas.addEventListener('pointermove', (e) => {
  if (!book) return;
  const p = point(e);
  if (!moving) {
    const t = hit(p);
    const v = lens();
    canvas.style.cursor =
      t || ticketAt(p) || (Math.abs(p.x - v.x) < v.w / 2 && Math.abs(p.y - v.y) < v.h / 2)
        ? 'pointer'
        : 'default';
    if (t?.k !== hover?.k || t?.host !== hover?.host) {
      hover = t;
      render();
    }
    return;
  }
  if (distance(moving.anchor, p) < 5 && !moving.moved) return;
  moving.moved = true;
  moving.cursor = p;
  const { k } = moving;
  if (k === 'a' || k === 'b') {
    const first = tab(k, 1);
    const n = clamp(1 + round(((p.x - first.x) * (k === 'a' ? -1 : 1)) / layout.step), 1, 4);
    if (n !== design[k]) edit({ [k]: n }, false);
  } else if (k === 'pods') {
    let n = 0;
    while (n < 6 && p.x >= ticket(n).x - layout.dx / 2) n++;
    if (n !== design.pods) edit({ pods: n }, false);
  } else render();
});
canvas.addEventListener('pointerup', (e) => {
  if (!moving) return;
  const d = moving,
    p = point(e),
    { k } = d;
  moving = undefined;
  hover = null;
  canvas.style.cursor = 'default';
  if (k === 'wire') {
    const other = d.end === 'from' ? 'to' : 'from';
    if (d.moved) {
      if (distance(p, layout[design.wired ? d.end : other]) < 30) {
        if (!design.wired) edit({ wired: true });
      } else if (design.wired) edit({ wired: false });
    } else if (design.wired) edit({ wired: false });
    else if (routeStart === other) edit({ wired: true });
    else routeStart = d.end;
  } else if (k === 'move') {
    const other = d.host === 'a' ? 'b' : 'a';
    if (d.moved) {
      if (canDrop(p, other)) {
        if (design[d.host] === 1) note = 'Leave one bay on each host.';
        else if (design[other] === 4) note = 'Four bays fit on this rail.';
        else edit({ [d.host]: design[d.host] - 1, [other]: design[other] + 1 });
      }
    } else {
      const t = run.pods.find(
        (t) => t.host === d.host.toUpperCase() && t.slot === d.i && t.at <= seek && t.end > seek,
      );
      const j =
        t && run.jobs.find((j) => j.attempts.some((a) => a.pod === t.id && a.at <= seek && a.end > seek));
      if (j) inspectTicket(j.id);
      else
        note = t
          ? 'Pod ' +
            t.id +
            ' · FFmpeg container · ' +
            (t.ready !== null && seek >= t.ready ? 'Ready' : 'Starting')
          : 'Empty bay · drag a bay across to move capacity.';
    }
  } else if (!d.moved) {
    if (k === 'pods') edit({ pods: d.i === design.pods ? d.i - 1 : d.i });
    else edit({ [k]: d.i ?? (design[k] === 4 ? 3 : design[k] + 1) });
  } else {
    storePrior(d.old);
    colorCost();
  }
  render();
});
canvas.addEventListener('pointercancel', () => {
  if (!moving) return;
  const prior = moving.old;
  moving = undefined;
  hover = null;
  canvas.style.cursor = 'default';
  if (design !== prior) edit(prior, false);
  else render();
});
canvas.addEventListener('keydown', (e) => {
  const key = e.key;
  if (!book) return;
  if (/^[1-6]$/.test(key)) {
    selected = Number(key);
    note = '';
    render();
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    e.preventDefault();
    focus = (focus + (key === 'ArrowLeft' || key === 'ArrowUp' ? 3 : 1) + 4) % 4;
    note = '';
    render();
  } else if (key === 'Enter') {
    e.preventDefault();
    edit({ wired: !design.wired });
  } else if (['+', '=', '-', '_'].includes(key)) {
    e.preventDefault();
    const k = keys[Math.max(0, focus)];
    if (k === 'wire') edit({ wired: !design.wired });
    else
      edit({
        [k]: clamp(
          design[k] + (key === '+' || key === '=' ? 1 : -1),
          k === 'pods' ? 0 : 1,
          k === 'pods' ? 6 : 4,
        ),
      });
  }
});
document.addEventListener('keydown', (e) => {
  if (!book || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    toggle();
  }
  if (e.key.toLowerCase() === 'z') restore();
  if (e.key.toLowerCase() === 'r') edit(starter);
  if (e.key === 'Escape') {
    note = '';
    focus = -1;
    routeStart = '';
    render();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) toggle();
});
async function boot() {
  const font = new FontFace('Super Pixel Bitmap', 'url(' + artFiles.font + ')');
  document.fonts.add(await font.load());
  await Promise.all(
    Object.entries(artFiles)
      .filter(([k]) => k !== 'font')
      .map(async ([key, url]) => {
        const im = new Image();
        im.src = url;
        await im.decode();
        art[key] = im;
      }),
  );
  Workshop.prepareCargo(art['/machines/pallet-yard.png']);
  const bytes = Uint8Array.from(atob(records), (b) => b.charCodeAt(0));
  book = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  Workshop.pixelDensity(screenEl);
  loaded();
  resize();
  new ResizeObserver(resize).observe(screenEl);
  window.addEventListener('resize', resize);
  play.onclick = toggle;
  slider.oninput = () => setTime(Number(slider.value));
  jump.onclick = () => setTime(seek < book.cut[0] || seek === book.duration ? book.cut[0] : book.duration);
  $('#undo').onclick = restore;
  $('#reset').onclick = () => edit(starter);
}
boot().catch((e) => {
  hint.textContent = 'Could not load this study. Open it in a current desktop browser.';
  console.error(e);
});
