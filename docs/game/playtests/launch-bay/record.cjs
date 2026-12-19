// Offline study. From this directory, run node record.cjs after installing app and tools/art/lunar dependencies.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../../..');
const lib = path.join(root, 'app/src/lib');
const fromApp = createRequire(path.join(root, 'app/package.json'));
const budget = 8.16;
const bundle = fromApp('esbuild').buildSync({
  stdin: {
    contents: [
      'export { InfrastructureRun } from "./game/infrastructure/runtime";',
      'export { validPlan } from "./game/infrastructure/plan";',
      'export { installed } from "./pallet/works/advanced-fleet-run";',
      'export { seniorClusters } from "./pallet/works/advanced-fleet-cluster";',
    ].join('\n'),
    loader: 'ts',
    resolveDir: lib,
  },
  alias: { $lib: lib },
  define: { __RELEASE_VERSION__: JSON.stringify(fromApp('./package.json').version) },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
});
const adapter = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(adapter, adapter.exports, fromApp);
const { InfrastructureRun, validPlan, installed, seniorClusters } = adapter.exports;
const farm = seniorClusters.find((c) => c.id === 'overnight-farm' && c.goal === 1);
const batch = farm.demand.jobs[0];
const parcel = farm.batches[batch.service];
const work = parcel.contents.length * parcel.ms;
const incident = { kind: 'host', target: 'A', at: 5, until: 12 };
const demand = { ...farm.demand, jobs: [{ ...batch, workMs: work }], faults: [incident] };
const seed = 7143;
const duration = demand.duration * 1000;
const arrival = batch.at * 1000;
const cut = [incident.at * 1000, incident.until * 1000];
const target = batch.count;

function planFor(a, b, parallel, on) {
  // The ordinary Apps host and its workload settings stay at the board defaults.
  const plan = installed(farm, [1, 1, 1, 0, ...farm.start.slice(4)]);
  const [gpu, apps] = plan.hosts;
  plan.hosts = [{ ...gpu, id: 'A', width: a }, { ...gpu, id: 'B', width: b, y: 7 }, apps];
  const master = plan.workloads.find((w) => w.id === 'master');
  if (!parallel) plan.workloads = plan.workloads.filter((w) => w !== master);
  else {
    master.replicas = parallel;
    // Retain the same Pods on disconnect. They are not subscribed to video.
    if (!on) master.service = 'unbound';
  }
  assert(validPlan(plan));
  return plan;
}
function observe(plan) {
  const run = new InfrastructureRun(plan, demand, seed);
  const jobs = [],
    pods = [],
    states = [];
  const byTicket = new Map(),
    byPod = new Map();
  const occupied = new Map();
  // The engine owns placement (host). Give each Pod a fixed drawing slot
  // on its assigned host. Freed spots may be reused by later Pods.
  function release(id, end) {
    const p = byPod.get(id);
    assert(p && p.end === duration);
    p.end = end;
    assert.equal(occupied.get(p.host + p.slot), id);
    occupied.delete(p.host + p.slot);
  }
  run.onJob = (event, ticket, at, service, host, pod, start, due) => {
    assert.equal(service, batch.service);
    if (event === 'queued') {
      const job = { id: jobs.length + 1, at, done: null, attempts: [] };
      byTicket.set(ticket, job);
      jobs.push(job);
      return;
    }
    const job = byTicket.get(ticket);
    if (event === 'assigned') {
      assert.equal(due - start, work);
      job.attempts.push({ host, pod, at, start, due, end: duration, result: 'cutoff' });
    } else {
      const attempt = job.attempts.at(-1);
      assert.equal(attempt.host, host);
      if (event === 'done') {
        assert.equal(pod, attempt.pod);
        assert.equal(attempt.due, at);
        job.done = at;
      } else {
        assert.equal(event, 'retry');
        assert.equal(at, cut[0]);
      }
      attempt.end = at;
      attempt.result = event;
      // Each Job Pod is taken out of service on completion or host loss.
      release(attempt.pod, at);
    }
  };
  // Only sample after the engine has opened each interval. Mid-interval
  // finishes/requeues come directly from its delivery observer above.
  for (let at = 0; at < duration; at += run.engine.intervalMs) {
    run.advanceTo(at + 1);
    const frame = run.snapshot();
    const group = frame.groups.find((g) => g.id === 'master');
    const [a, b] = frame.nodes;
    const now = { a: a.phase, b: b.phase, pending: group?.pending ?? 0, desired: group?.desired ?? 0 };
    const prev = states.at(-1);
    if (!prev || Object.keys(now).some((k) => prev[k] !== now[k])) states.push({ at, ...now });
    // Unassigned Pods disappear too if power cuts the host.
    for (const id of [...occupied.values()]) if (!run.controller.pods.has(id)) release(id, at);
    for (const node of [a, b])
      for (const p of node.pods) {
        assert.equal(p.group, 'master');
        if (!byPod.has(p.id)) {
          let slot = 0;
          while (occupied.has(node.id + slot)) slot++;
          assert(slot < node.size);
          const saved = { id: p.id, host: node.id, slot, at: p.createdAt, ready: null, end: duration };
          occupied.set(node.id + slot, p.id);
          byPod.set(p.id, saved);
          pods.push(saved);
        }
        const saved = byPod.get(p.id);
        if (p.phase === 'ready' && saved.ready === null) saved.ready = at;
      }
  }
  run.advanceTo(duration);
  const { cost, completed, retries, waiting } = run.snapshot();
  assert.equal(jobs.length, target);
  assert.equal(jobs.filter((j) => j.done !== null).length, completed);
  assert.equal(
    jobs.filter((j) => j.done === null && j.attempts.at(-1)?.result !== 'cutoff').length,
    waiting,
  );
  const attempts = jobs.flatMap((j) => j.attempts);
  assert.equal(attempts.filter((t) => t.result === 'retry').length, retries);
  for (const t of attempts) {
    const p = byPod.get(t.pod);
    assert(p && p.host === t.host && p.ready !== null && p.ready <= t.at && t.end === p.end);
  }
  const pass = completed >= target && cost <= budget;
  const last = completed ? Math.max(...jobs.map((j) => j.done ?? 0)) : null;
  return { cost, completed, retries, pass, last, jobs, pods, states };
}
const runs = {};
for (let a = 1; a <= 4; a++)
  for (let b = 1; b <= 4; b++)
    for (let p = 0; p <= 6; p++)
      for (const on of [0, 1]) {
        const key = [a, b, p, on].join('-');
        runs[key] = observe(planFor(a, b, p, on));
      }
const report = { seed, duration, arrival, work, cut, budget, runs };

const { PNG } = require(path.join(root, 'tools/art/lunar/node_modules/pngjs'));
const imageCache = {},
  art = {},
  stat = path.join(root, 'app/static');
const atlas = (name) => require(path.join(lib, 'pallet/works', name + '.json'));
function register(key, source, cell) {
  const image = (imageCache[source] ??= PNG.sync.read(
    fs.readFileSync(path.join(stat, 'machines', source + '.png')),
  ));
  const [x, y, w, h] = cell || [0, 0, image.width, image.height];
  let left = w,
    top = h,
    right = -1,
    bottom = -1;
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      if (image.data[4 * ((y + v) * image.width + x + u) + 3]) {
        left = Math.min(left, u);
        right = Math.max(right, u);
        top = Math.min(top, v);
        bottom = Math.max(bottom, v);
      }
    }
  const frame = new PNG({ width: right - left + 1, height: bottom - top + 1 });
  PNG.bitblt(image, frame, x + left, y + top, frame.width, frame.height, 0, 0);
  art[key] = 'data:image/png;base64,' + PNG.sync.write(frame).toString('base64');
}
register('rabbit', 'stack/rabbitmq');
register('kube', 'kube-service');
register('crane', 'client');
register('pod', 'pods/render-ready');
for (let i = 1; i <= 5; i++) register('podBoot' + i, 'pods/render-starting-' + i);
register('mount', 'node-mount');
register('hub', 'fiber-switch', [0, 0, 64, 54]);
register('hubLive', 'fiber-switch', [64, 0, 64, 54]);
register('plinth', 'foundation', [0, 0, 160, 160]);
register('socket', 'pallet-gpu', atlas('gpu').seat[0]);
register('socketOn', 'pallet-gpu', atlas('gpu').seat[1]);
for (const [key, kind, i] of [
  ['rackBoot', 'boot', 0],
  ['rackEmpty', 'empty', 0],
  ['rackFault', 'fault', 0],
])
  register(key, 'pallet-pods', atlas('pod-rack')[kind][i]);
for (const [i, cell] of atlas('pod-rack').video.entries()) register('blade' + i, 'pallet-pods', cell);
for (const [row, name] of ['tile', 'tileE', 'tileS', 'tileES'].entries())
  for (let i = 0; i < (row ? 1 : 3); i++)
    register(name + (i || ''), 'deck-tiles', [i * 48, row * 42, 48, 42]);
register('rocketBuilt', 'pallet-models', atlas('models').rockets[0][5]);
register('rocketGhost', 'pallet-models', atlas('models').ghosts[0]);
const loom = require(path.join(lib, 'factory/ethernet-loom.json'));
for (const src of [loom.sheet, ...Object.values(loom.urls).flat(), '/machines/pallet-yard.png']) {
  art[src] = 'data:image/png;base64,' + fs.readFileSync(path.join(stat, src)).toString('base64');
}
Object.assign(art, require('./film.cjs'), require('./viewer.cjs'));
for (const [name, file, type] of [
  ['sky', 'orbital-sky.webp', 'image/webp'],
  ['moon', 'orbital-moon.png', 'image/png'],
  ['font', 'fonts/SuperPixelBitmap-Regular.woff2', 'font/woff2'],
])
  art[name] = 'data:' + type + ';base64,' + fs.readFileSync(path.join(stat, file)).toString('base64');
const helpers = fromApp('esbuild').buildSync({
  stdin: {
    contents: [
      "export {pixelDensity,alignedSpan} from './factory/pixel-density';",
      "export {AnimationFrames} from './ui/animation-frames';",
      "export {fiber} from './pallet/fiber';",
      "export {socketRise} from './factory/floor-cable';",
      "export {jackSprite,jackOrigin,cableJackFacing} from './factory/ethernet-jack';",
      "export {prepareCargo,box,dock,dockSlot} from './pallet/cargo';",
      "export {paintPodPanel} from './pallet/works/pod-panel';",
    ].join('\n'),
    resolveDir: lib,
  },
  bundle: true,
  write: false,
  format: 'iife',
  alias: { $lib: lib },
  globalName: 'Workshop',
});
const payload = require('node:zlib').gzipSync(JSON.stringify(report), { level: 9 }).toString('base64');
const resources = [
  '/* Generated by record.cjs from game artwork, shared display helpers and simulation runs. */',
  helpers.outputFiles[0].text,
  'const artFiles=' + JSON.stringify(art) + ';',
  'const records=' + JSON.stringify(payload) + ';',
  '',
];
fs.writeFileSync(path.join(__dirname, 'resources.js'), resources.join('\n'));
console.log(
  Object.keys(runs).length,
  'replays exported.',
  Object.values(runs).filter((run) => run.pass).length,
  'passing builds.',
);
