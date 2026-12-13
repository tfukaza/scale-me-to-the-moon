import { expect, it } from 'vitest';
import { Factory } from '../engine';
import { changeService, newService, serviceSnapshot } from '../service';
import { fiberMount, link, offers, place, setReplyBlock, type Machine } from '../topology';
import { Tutorial, tutorialBoard } from '../tutorial';
import { startTutorialMeasurement, tutorialProfile } from '../tutorial-profile';

function workshop(introductory = false, manualAudienceCheck = false) {
	const board = tutorialBoard();
	const service = newService('online');
	const guide = new Tutorial(introductory, manualAudienceCheck);
	const sim = new Factory(board, offers[0], 7143, service, guide.workload);
	const snapshot = () => guide.snapshot(sim);
	const task = () => snapshot().task?.kind;
	function tick(seconds: number) {
		for (let i = 0; i < seconds; i++) guide.tick(sim);
	}
	function wire(a: Machine, b: Machine) {
		expect(link(board, a, b)).toBe(true);
		guide.invalidate();
	}
	return { board, service, guide, sim, snapshot, task, tick, wire };
}

it('scores the manual tutorial sample only after Measure and allows another attempt', () => {
	const { board, guide, sim, snapshot, tick, wire } = workshop(true, true);
	expect(guide.startAudienceCheck(sim)).toBe(false);
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	tick(16);
	expect(snapshot()).toMatchObject({ reading: null, audienceCheck: null });

	const ingress = board.links[0][2]!;
	setReplyBlock(board, ingress, true);
	expect(guide.startAudienceCheck(sim)).toBe(true);
	tick(8);
	expect(snapshot()).toMatchObject({ reading: null, audienceCheck: { freshAuthorReplies: 0 } });

	setReplyBlock(board, ingress, false);
	expect(guide.startAudienceCheck(sim)).toBe(true);
	tick(8);
	expect(snapshot().audienceCheck).toEqual({ onTimePercent: 100, freshAuthorReplies: 1 });
	expect(snapshot().reading).toBeTruthy();
});

it('runs the tutorial profile through the campaign clock with the same sample as direct playback', () => {
	const { board, guide, sim, snapshot, tick, wire } = workshop(true, true);
	expect(startTutorialMeasurement(board, guide)).toBeUndefined();
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	const measured = startTutorialMeasurement(board, new Tutorial(true, true))!;
	const seconds = tutorialProfile.warmupSeconds + tutorialProfile.sampleSeconds;
	measured.run.step();
	expect(measured.factory.time).toBe(1);
	expect(measured.run.snapshot()).toEqual({});
	measured.run.finish();
	expect(guide.startAudienceCheck(sim)).toBe(true);
	tick(seconds);
	expect(measured.factory.time).toBe(seconds);
	expect(measured.run.snapshot()).toEqual({
		'On-time reads': snapshot().audienceCheck?.onTimePercent,
		'Fresh author reread': snapshot().audienceCheck?.freshAuthorReplies,
	});
});

it('ends the introductory tutorial after the first audience observation', () => {
	const { board, guide, sim, snapshot, tick, wire } = workshop(true);
	tick(1);
	expect(sim.time).toBe(1);
	expect(sim.lastRate).toBe(26);
	expect(snapshot().task?.kind).toBe('build');
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	tick(8);
	expect(snapshot().reading).toBeTruthy();
	guide.continue();
	expect(snapshot()).toMatchObject({ lesson: 'complete', task: null });
	expect(guide.canBuild(board, 'cache')).toBe(false);
	tick(8);
	expect(sim.lastRate).toBe(26);
});

it('keeps the introductory tutorial open until the replies return to the fiber', () => {
	const { board, guide, sim, snapshot, tick, wire } = workshop(true);
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	const ingress = board.links[0][2]!;
	setReplyBlock(board, ingress, true);
	tick(8);
	expect(sim.audienceRows.map(row => row.satisfaction)).toEqual([0, 0]);
	expect(sim.customerProfiles[0]).toMatchObject({ offered: 130, fulfilled: 0, trace: { ok: false } });
	guide.continue();
	expect(snapshot()).toMatchObject({ lesson: 'audience', reading: null });

	setReplyBlock(board, ingress, false);
	tick(8);
	const [readers, authors] = sim.customerProfiles;
	expect(readers).toMatchObject({ offered: 130, satisfaction: 100 });
	expect(readers.fulfilled + readers.pending).toBe(130);
	expect(authors.fulfilled).toBeGreaterThan(0);
	expect(snapshot().reading?.authorTrace).toMatchObject({ ok: true, kind: 'author' });
	guide.continue();
	expect(snapshot().lesson).toBe('complete');
});

it('teaches both bottlenecks with real traffic at the same demand before and after each fix', () => {
	const { board, service, guide, sim, snapshot, task, tick, wire } = workshop();
	expect(board.nodes).toHaveLength(1);
	const [fiber] = board.nodes;
	expect(fiber).toMatchObject(fiberMount);
	expect(task()).toBe('build');
	expect(guide.canBuild(board, 'cache')).toBe(false);
	const app = place(board, 'app', 230, 140)!;
	expect(guide.canBuild(board, 'app')).toBe(false);
	expect(task()).toBe('connect');
	wire(app, fiber);
	const db = place(board, 'primary', 460, 220)!;
	expect(task()).toBe('connect');
	wire(app, db);
	expect(task()).toBe('observe');
	tick(8);
	expect(sim.lastRate).toBe(26);
	expect(snapshot().reading?.readers.visits).toBeGreaterThan(0);
	expect(snapshot().reading?.authors.visits).toBeGreaterThan(0);
	expect(serviceSnapshot(service).uptime).toBe(100);
	guide.continue();
	tick(8);
	expect(sim.lastRate).toBe(76);
	const overloadedDb = snapshot().reading!;
	expect(overloadedDb.incoming).toBeGreaterThan(overloadedDb.capacity);
	expect(overloadedDb.waiting).toBeGreaterThan(0);
	expect(sim.machineSnapshot(app).waiting).toBe(0);
	guide.continue();

	expect(guide.canBuild(board, 'cache')).toBe(true);
	expect(guide.canBuild(board, 'balance')).toBe(false);
	const cache = place(board, 'cache', 352, 48)!;
	wire(app, cache);
	expect(snapshot().task).toMatchObject({ kind: 'connect', from: cache, to: db });
	wire(cache, db);
	tick(16);
	expect(sim.lastRate).toBe(76);
	const fixedDb = snapshot().reading!;
	expect(fixedDb.waiting).toBeLessThan(overloadedDb.waiting);
	expect(fixedDb.readers.satisfaction).toBeGreaterThan(overloadedDb.readers.satisfaction!);
	expect(fixedDb.cacheTrace?.steps.some(step => step.name === cache.label)).toBe(true);
	expect(fixedDb.authorTrace?.steps.some(step => step.name === db.label)).toBe(true);
	guide.continue();

	expect(snapshot().lesson).toBe('ttl');
	tick(19);
	const baseline = snapshot().ttlBefore!;
	expect(baseline).toMatchObject({ ttl: 8, offered: 76 * 16 });
	expect(baseline.staleTrace).toMatchObject({ stale: true, cacheLookup: { outcome: 'hit' } });
	expect(baseline.fresh / baseline.delivered).toBeLessThan(0.8);
	expect(baseline.onTime / baseline.offered).toBeGreaterThanOrEqual(0.95);
	guide.continue();
	expect(snapshot().lesson).toBe('ttl');
	expect(guide.tuneCache(sim, cache, 2)).toBe(true);
	tick(27);
	expect(snapshot().ttlAfter).toMatchObject({ ttl: 2, offered: 76 * 16, cost: baseline.cost });
	expect(snapshot().ttlReady).toBe(true);
	guide.continue();
	expect(cache.cachePolicy?.ttl).toBe(2);

	tick(8);
	expect(sim.lastRate).toBe(116);
	const overloadedApp = snapshot().reading!;
	expect(overloadedApp.incoming).toBeGreaterThan(overloadedApp.capacity);
	expect(overloadedApp.waiting).toBeGreaterThan(0);
	expect(sim.machineSnapshot(db).waiting).toBe(0);
	guide.continue();

	expect(guide.canBuild(board, 'app')).toBe(true);
	const second = place(board, 'app', 240, 288)!;
	const balancer = place(board, 'balance', 112, 185)!;
	wire(balancer, second);
	wire(second, db);
	wire(second, cache);
	wire(balancer, app);
	expect(snapshot().task).toMatchObject({ kind: 'reroute', from: fiber, to: app, destination: balancer });
	const ingress = board.links.find(([from]) => from === fiber.id)!;
	expect(link(board, fiber, balancer, ingress)).toBe(true);
	guide.invalidate();
	tick(16);
	expect(sim.lastRate).toBe(116);
	const fixedApps = snapshot().reading!;
	expect(fixedApps.waiting).toBeLessThan(overloadedApp.waiting);
	expect(fixedApps.branches[0]).toBeGreaterThan(0);
	expect(fixedApps.branches[1]).toBeGreaterThan(0);
	expect(fixedApps.readers.satisfaction).toBeGreaterThanOrEqual(95);
	expect(fixedApps.authorTrace?.version).toBe(fixedApps.authorTrace?.expected);
	expect(serviceSnapshot(service).uptime).toBe(100);
	expect(sim.surges.start).toBeNull();
	expect(sim.surges.last).toBeNull();

	guide.continue();
	expect(snapshot().lesson).toBe('complete');
	expect(snapshot().databaseAfter).toBe(fixedDb);
	expect(snapshot().appsAfter).toBe(fixedApps);
	guide.continue();
	expect(guide.canBuild(board, 'router')).toBe(true);
	tick(4);
	expect(sim.lastRate).toBe(116);
});

function wiredCacheTutorial(lead = 0) {
	const game = workshop();
	const { board, guide, tick, wire } = game;
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	tick(8 + lead);
	guide.continue();
	tick(8);
	guide.continue();
	const cache = place(board, 'cache', 352, 48)!;
	wire(cache, db);
	wire(app, cache);
	tick(24);
	guide.continue();
	tick(19);
	return { ...game, db, cache };
}

it.each([0.5, 1])('supports a %s second setting across edit timings', ttl => {
	for (let lead = 0; lead < 8; lead++) {
		const { sim, cache, guide, tick, snapshot } = wiredCacheTutorial(lead);
		expect(snapshot().ttlBefore?.staleTrace?.expected).toBeGreaterThan(1);
		const oldExpiry = sim.cacheSnapshot(cache.id).lastExpiry;
		expect(guide.tuneCache(sim, cache, ttl)).toBe(true);
		expect(sim.cacheSnapshot(cache.id).lastExpiry).toBe(oldExpiry);
		sim.customer('read');
		tick(27);
		const trial = snapshot().ttlAfter!;
		expect(trial).toMatchObject({ ttl, offered: 76 * 16, onTime: 76 * 16 });
		expect(trial.fresh / trial.delivered).toBeGreaterThanOrEqual(0.8);
		expect(snapshot().ttlReady).toBe(true);
	}
});

it('qualifies a two-second lifetime when its measured freshness meets the target', () => {
	const runs = [0, 1].map(lead => wiredCacheTutorial(lead));
	const results = runs.map(({ sim, cache, guide, tick, snapshot }) => {
		expect(guide.tuneCache(sim, cache, 2)).toBe(true);
		tick(27);
		expect(snapshot().ttlAfter?.onTime).toBe(76 * 16);
		return snapshot().ttlReady;
	});
	expect(results).toContain(true);
	expect(results).toContain(false);
});

it('restarts TTL measurements after rapid edits, outages and broken cache wiring', () => {
	const { board, sim, service, db, cache, guide, tick, snapshot, wire } = wiredCacheTutorial();
	expect(guide.tuneCache(sim, cache, 0.5)).toBe(true);
	tick(11);
	expect(snapshot().ttlProgress?.sampled).toBeGreaterThan(0);
	expect(guide.tuneCache(sim, cache, 2)).toBe(true);
	expect(snapshot().ttlProgress).toBeUndefined();
	tick(9);
	changeService(service);
	tick(6);
	expect(snapshot()).toMatchObject({ task: { kind: 'restore' }, ttlAfter: null });
	changeService(service);
	tick(6);
	board.links = board.links.filter(([from, to]) => from !== cache.id || to !== db.id);
	tick(27);
	expect(snapshot()).toMatchObject({ task: { kind: 'connect' }, ttlAfter: null, ttlReady: false });
	expect(guide.tuneCache(sim, cache, 0.5)).toBe(false);
	guide.continue();
	expect(snapshot().lesson).toBe('ttl');
	wire(cache, db);
	tick(16);
	expect(snapshot().ttlAfter).toBeNull();
	tick(11);
	expect(snapshot().ttlAfter).toMatchObject({ ttl: 2, offered: 76 * 16 });
	expect(snapshot().ttlReady).toBe(true);
});

it('finishes guiding cache wiring before asking to restore the author connection', () => {
	const { board, guide, snapshot, tick, wire } = workshop();
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	tick(8);
	guide.continue();
	tick(8);
	guide.continue();

	const cache = place(board, 'cache', 352, 48)!;
	board.links.pop(); // Remove the app-to-primary cable.
	guide.invalidate();
	expect(snapshot()).toMatchObject({ lesson: 'cache', task: { kind: 'connect', from: cache, to: db } });
	wire(cache, db);
	expect(snapshot().task).toMatchObject({ kind: 'connect', from: app, to: cache });
	wire(app, cache);
	expect(snapshot().task).toMatchObject({ kind: 'connect', from: app, to: db });
	wire(app, db);
	expect(snapshot().task).toMatchObject({ kind: 'observe', target: db });
	tick(16);
	expect(snapshot().reading?.cacheTrace).toBeTruthy();
	expect(snapshot().reading?.authorTrace).toBeTruthy();
});

it('restarts observations after a cable is undone or the service needs restoring', () => {
	const { board, service, guide, snapshot, task, tick, wire } = workshop();
	const [fiber] = board.nodes;
	const app = place(board, 'app', 230, 140)!;
	const db = place(board, 'primary', 460, 220)!;
	wire(fiber, app);
	wire(app, db);
	tick(4);
	board.links.pop();
	guide.invalidate();
	expect(task()).toBe('connect');
	tick(4);
	expect(snapshot().reading).toBeNull();
	wire(app, db);
	tick(7);
	expect(snapshot().reading).toBeNull();
	changeService(service);
	guide.invalidate();
	expect(task()).toBe('restore');
	tick(4);
	expect(snapshot().reading).toBeNull();
	expect(serviceSnapshot(service).uptime).toBeLessThan(100);
	changeService(service);
	tick(7);
	expect(snapshot().reading).toBeNull();
	tick(1);
	expect(snapshot().reading?.authors.visits).toBeGreaterThan(0);
});
