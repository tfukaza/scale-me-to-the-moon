import { describe, expect, it } from 'vitest';
import { CityWorld } from '../city/world';
import { equipment, singleSite } from '../city/network';
import { consumer, append, consume, upload, type Stream } from '../city/operations';
import { starter } from '../topology';
function run(w: CityWorld, count = 1) {
	for (let i = 0; i < count; i++) w.tick();
}
function multiSite() {
	const w = new CityWorld(),
		core = w.s.layout.sites[0],
		edge = w.buildSite({ x: -1024, y: 0 })!,
		remote = w.buildSite({ x: 2304, y: 0 })!;
	for (const [id, x, y] of [
		['fiber', 128, 224],
		['gateway', 320, 96],
	] as const)
		w.move(id, edge.id, { x, y });
	for (const [id, x, y] of [
		['reader', 224, 96],
		['index', 416, 64],
		['analytics', 224, 288],
		['backup', 480, 256],
	] as const)
		w.move(id, remote.id, { x, y });
	w.connect(edge.id + '-port', core.id + '-port');
	w.connect(core.id + '-port', remote.id + '-port');
	return w;
}
function recoveryLine(w: CityWorld) {
	const site = w.net.units.get('reader')!.site;
	return w.s.layout.cables.find((c) => c.trunk && w.net.units.get(c.to)?.site === site)!;
}
describe('connected Everything Floor', () => {
	it('keeps saved copy deadlines and expires a new half-second entry between clock ticks', () => {
		const w = new CityWorld();
		w.act('read', { at: 110 });
		run(w);
		const deadline = w.s.caches.cache.expires;
		w.s.policy.ttl = 0.5;
		const restored = CityWorld.load(w.save());
		expect(restored.s.policy.ttl).toBe(0.5);
		restored.act('read', { at: 1090 });
		run(restored);
		expect(restored.s.caches.cache.expires).toBe(deadline);
		expect(restored.s.lastManual).toMatchObject({
			cacheLookup: { outcome: 'hit', version: 1 },
			headline: { returned: 1, expected: 2, stale: true },
		});

		delete restored.s.caches.cache;
		restored.act('read', { at: 2150 });
		restored.act('read', { at: 2750 });
		run(restored);
		expect(restored.s.samples.some(sample => sample.time === 2 &&
			sample.cacheLookup?.outcome === 'hit' && sample.cacheLookup.remainingMs < 500)).toBe(true);
		expect(restored.s.lastManual).toMatchObject({
			cacheLookup: { outcome: 'expired', version: 2 },
			headline: { returned: 2, expected: 2, stale: false },
		});
	});
	it('scores scheduled demand separately from probes and rebases the cost and timing window', () => {
		const w = new CityWorld();
		run(w, 2);
		w.startScorecard();
		const total = w.s.offered;
		for (let i = 0; i < 5; i++) w.act('redirect');
		run(w);
		expect(w.s.score.offered).toBe(w.s.offered - total - 5);
		expect(w.s.score.cost).toBeCloseTo(w.hourly / 3600);
		expect(w.scorecard().workload).toContain('2–3 s');
		const reloaded = CityWorld.load(w.save());
		run(w, 4);
		run(reloaded, 4);
		expect(reloaded.scorecard()).toEqual(w.scorecard());
	});
	it('scores a blackout as missing scheduled replies with no delivered latency sample', () => {
		const w = new CityWorld();
		w.startScorecard();
		w.toggle(w.s.layout.cables.find(c => c.from === 'fiber')!.id);
		run(w);
		const rows = w.scorecard().rows;
		expect(w.s.score.missing).toBe(w.s.score.offered);
		expect(rows.find(row => row.id === 'Publishing-uptime')?.value).toBe('0 / 1 · 0%');
		expect(rows.find(row => row.id === 'Response time-p95')?.value).toBeNull();
	});
	it('grades lost acknowledgements independently of their committed effect and observes stale cached replies', () => {
		const w = new CityWorld();
		w.s.dropAck = true;
		run(w, 4);
		expect(w.s.score.committedWithoutReply).toBe(1);
		expect(w.s.score.missing).toBe(1);
		expect(w.s.score.checkedFreshness).toBeGreaterThan(w.s.score.fresh);
	});
	it('starts every workload on one large working factory platform', () => {
		const w = new CityWorld();
		run(w, 30);
		expect(w.s.layout.units.every((n) => n.site === w.s.layout.sites[0].id)).toBe(true);
		expect(w.s.layout.sites).toHaveLength(1);
		expect(w.s.failed).toBe(0);
		expect(w.s.served).toBeGreaterThan(140);
		expect(w.s.objects.object.full).toBeGreaterThan(0);
		expect(w.s.consumers.index.version).toBeGreaterThan(1);
		expect(w.s.dbs.writer.charges).toBeGreaterThan(0);
		expect(w.s.consumers.chat.messages).toBeGreaterThan(0);
		expect(w.s.consumers.analytics.clicks).toBeGreaterThan(0);
	});
	it('isolates remote reads and catch-up from local checkout, including across reload', () => {
		const w = multiSite();
		run(w, 4);
		const c = recoveryLine(w);
		w.toggle(c.id);
		const version = w.s.copies.reader.version,
			index = w.s.consumers.index.version,
			charges = w.s.dbs.writer.charges;
		w.act('publish');
		w.act('checkout');
		run(w, 4);
		expect(w.s.copies.reader.version).toBe(version);
		expect(w.s.consumers.index.version).toBe(index);
		expect(w.s.dbs.writer.version).toBeGreaterThan(version);
		expect(w.s.dbs.writer.charges).toBeGreaterThan(charges);
		const restored = CityWorld.load(w.save());
		for (const other of [w, restored]) {
			other.toggle(c.id);
			run(other, 5);
		}
		expect(w.s.copies.reader.version).toBeGreaterThan(version);
		expect(w.s.consumers.index.version).toBeGreaterThan(index);
		expect(restored.s).toEqual(w.s);
	});
	it('uses an alternate transit path while capacity permits, and charges its lease', () => {
		const w = multiSite(),
			oldCost = w.hourly;
		const [, edge, recovery] = w.s.layout.sites;
		expect(w.connect(edge.id + '-port', recovery.id + '-port')).toBe('');
		w.toggle(recoveryLine(w).id);
		expect(w.net.path('writer', 'reader')?.filter((c) => c.trunk)).toHaveLength(2);
		expect(w.hourly).toBeGreaterThan(oldCost);
		const backup = w.s.layout.cables.at(-1)!;
		backup.bandwidth = 1;
		expect(w.net.send(w.net.path('writer', 'reader')!)).toBe(true);
		expect(w.net.path('writer', 'reader')).toBeUndefined();
	});
	it('protects private render work during ingress cuts and requires an intact output path', () => {
		const w = new CityWorld();
		run(w);
		const c = w.s.layout.cables.find((c) => c.from === 'fiber')!;
		w.toggle(c.id);
		run(w, 2);
		expect(w.s.objects.object.previews).toBe(1);
		const output = w.s.layout.cables.find((c) => c.from === 'worker')!;
		w.toggle(output.id);
		run(w, 6);
		expect(w.s.objects.object.full).toBe(0);
		w.toggle(output.id);
		run(w, 5);
		expect(w.s.objects.object.full).toBe(1);
	});
	it('allows only protocol-compatible endpoints and sensible physical placement', () => {
		const w = new CityWorld();
		expect(w.connect('gateway', 'cache')).toContain('HTTP');
		expect(w.connect('gateway', 'writer')).toContain('queries');
		expect(w.buildSite({ x: 0, y: 0 })).toBeUndefined();
		const site = w.buildSite({ x: -1800, y: -600 })!;
		expect(w.build(site.id, 'app', { x: 0, y: 0 })).toBeUndefined();
		expect(w.build(site.id, 'app', { x: 64, y: 64 })).toBeUndefined();
		const worker = w.build(site.id, 'worker', { x: 192, y: 192 })!;
		expect(w.connect('object', worker.id)).toBe('');
		expect(w.net.path('object', worker.id)).toBeUndefined();
		w.connect(w.s.layout.sites[0].id + '-port', site.id + '-port');
		expect(w.net.path('object', worker.id)).toHaveLength(2);
		expect(w.move(worker.id, site.id, { x: 64, y: 64 })).toBe(false);
		expect(w.move(worker.id, w.s.layout.sites[0].id, { x: 192, y: 352 })).toBe(true);
		expect(w.net.path('object', worker.id)).toHaveLength(1);
	});
	it('makes a lost charge acknowledgement retryable with the original order key', () => {
		const w = new CityWorld();
		run(w, 2);
		const before = w.s.dbs.writer.charges;
		w.s.dropAck = true;
		w.act('checkout');
		run(w);
		expect(w.s.lastManual?.detail).toContain('Acknowledgement lost');
		w.act('checkout', { retry: true });
		run(w);
		expect(w.s.dbs.writer.charges).toBe(before + 1);
		expect(w.s.duplicates).toBe(1);
		expect(w.s.lastManual?.ok).toBe(true);
	});
	it('returns a saved payment receipt through a different app and writer after reload', () => {
		const w = new CityWorld();
		run(w);
		const site = w.s.layout.sites[0];
		const app = w.build(site.id, 'app', { x: 256, y: 320 })!;
		const writer = w.build(site.id, 'writer', { x: 1024, y: 352 })!;
		expect(w.connect('gateway', app.id)).toBe('');
		expect(w.connect(app.id, writer.id)).toBe('');
		w.s.dropAck = true;
		w.act('checkout');
		run(w);
		expect(w.s.lastManual?.detail).toContain('Acknowledgement lost');
		const first = w.s.lastManual?.units.includes(app.id) ? app.id : 'app';
		const alternateWriter = first === app.id ? 'writer' : writer.id;
		const charges = Object.values(w.s.dbs).reduce((total, db) => total + db.charges, 0);
		const save = w.save();
		for (const legacy of [false, true]) {
			const state = JSON.parse(save);
			if (legacy) delete state.paymentReceipts;
			const restored = CityWorld.load(JSON.stringify(state));
			restored.toggle(first);
			restored.act('checkout', { retry: true });
			run(restored);
			expect(restored.s.lastManual).toMatchObject({ ok: true, units: expect.arrayContaining([alternateWriter]) });
			expect(restored.s.lastManual?.steps.join(' ')).toContain('Original charge receipt returned');
			expect(restored.s.duplicates).toBe(1);
			expect(Object.values(restored.s.dbs).reduce((total, db) => total + db.charges, 0)).toBe(charges);
		}
	});
	it('distinguishes atomic reservations and competing stale inventory reads', () => {
		for (const atomic of [true, false]) {
			const w = new CityWorld();
			run(w);
			w.s.policy.atomic = atomic;
			w.s.dbs.writer.slots = 1;
			w.act('checkout');
			w.act('checkout');
			run(w);
			expect(w.s.dbs.writer.oversells).toBe(atomic ? 0 : 1);
		}
	});
	it('compares designs with an identical offered workload and detects the overloaded tier', () => {
		const w = new CityWorld();
		run(w, 4);
		const other = CityWorld.load(w.save());
		other.s.policy.edge = true;
		for (const trial of [w, other]) {
			trial.s.surge = 'redirect';
			trial.s.surgeUntil = 18;
			run(trial, 18);
		}
		expect(w.s.offered).toBe(other.s.offered);
		expect(other.s.served).toBeGreaterThan(w.s.served);
		expect(other.s.origin).toBeLessThan(w.s.origin);
		expect(other.s.cost).toBeLessThanOrEqual(w.s.cost);
	});
	it('fences the old writer and restores a backup independently of replica promotion', () => {
		const w = new CityWorld();
		run(w, 4);
		expect(w.promote('reader')).toBe(false);
		const version = w.s.vaults.backup.version;
		w.deleteHeadline('writer');
		expect(w.s.dbs.writer.deleted).toBe(true);
		expect(w.captureBackup('backup')).toBe(true);
		expect(w.s.dbs.writer.version).toBe(version);
		w.toggle('writer');
		expect(w.promote('reader')).toBe(true);
		w.toggle('writer');
		expect(w.net.units.get('writer')?.role).toBe('reader');
		w.act('publish');
		run(w, 3);
		expect(w.s.dbs.reader.version).toBeGreaterThan(version);
	});
	it('counts genuinely expired work without inventing new expirations during replay', () => {
		const w = new CityWorld();
		w.toggle('index');
		run(w, 26);
		expect(w.s.consumers.analytics.clicks).toBeGreaterThan(0);
		expect(w.s.consumers.index.offset).toBe(0);
		w.toggle('index');
		run(w, 5);
		const c = w.s.consumers.index;
		expect(c.skipped).toBeGreaterThan(0);
		const expired = c.skipped;
		expect(w.replayEvents('index')).toBe(true);
		run(w, 6);
		expect(c.replays).toBeGreaterThan(0);
		expect(c.skipped).toBe(expired);
	});
	it('recovers chat after a public cut even while durable deliveries continue privately', () => {
		const w = new CityWorld();
		w.act('subscribe');
		run(w, 8);
		const session = w.s.sessions.chat;
		expect(session.connected).toBe(true);
		expect(session.live).toBeGreaterThan(0);
		const publicLine = w.s.layout.cables.find((c) => c.from === 'fiber')!;
		w.toggle(publicLine.id);
		run(w);
		expect(session.connected).toBe(false);
		w.toggle(publicLine.id);
		w.act('message');
		run(w, 4);
		expect(w.s.consumers.chat.messages).toBeGreaterThan(session.seen);
		w.act('subscribe');
		run(w);
		expect(session.recovered).toBeGreaterThan(0);
		expect(session.connected).toBe(true);
	});
	it('counts repeated crawl URLs once and can read an outdated nearby-driver index', () => {
		const w = new CityWorld();
		run(w, 2);
		w.act('crawl');
		w.act('crawl');
		run(w, 3);
		expect(w.s.consumers.index.crawled).toBe(1);
		expect(w.s.consumers.index.duplicateUrls).toBe(1);
		const line = w.s.layout.cables.find((c) => c.from === 'log' && c.to === 'index')!;
		const location = w.s.consumers.index.location;
		w.toggle(line.id);
		w.act('location');
		run(w, 3);
		w.act('nearby');
		run(w);
		expect(w.s.lastManual?.steps.join(' ')).toContain('index update ' + location);
		expect(w.s.dbs.writer.latestLocation).toBeGreaterThan(location);
	});
	it('scales ready copies under sustained traffic, drains after quiet and keeps the old revision serving through a bad rollout', () => {
		const w = new CityWorld();
		const f = w.s.fleets.app;
		w.deploy('app', false);
		run(w);
		expect(f.copies.some((c) => c.phase === 'failed')).toBe(true);
		expect(w.s.failed).toBe(0);
		w.s.surge = 'read';
		w.s.surgeUntil = 16;
		run(w, 12);
		expect(f.copies.filter((c) => c.phase === 'ready').length).toBeGreaterThan(1);
		w.deploy('app', true);
		run(w, 26);
		expect(f.copies.filter((c) => c.phase === 'ready')).toHaveLength(1);
		expect(f.copies.find((c) => c.phase === 'ready')?.revision).toBe(3);
	});
	it('requires connectivity for remote commit acknowledgements while an asynchronous local commit can succeed', () => {
		const w = multiSite();
		run(w, 2);
		w.toggle(recoveryLine(w).id);
		w.s.policy.sync = true;
		const v = w.s.dbs.writer.version;
		w.act('publish');
		run(w);
		expect(w.s.lastManual?.ok).toBe(false);
		expect(w.s.dbs.writer.version).toBeGreaterThan(v);
		w.s.policy.sync = false;
		w.act('publish');
		run(w);
		expect(w.s.lastManual?.ok).toBe(true);
	});
	it('keeps new replicas cold until their own source has delivered and a cut invalidates data already in transit', () => {
		const w = multiSite();
		const site = w.s.layout.sites[2];
		const copy = w.build(site.id, 'reader', { x: 480, y: 160 })!;
		expect(copy).toBeTruthy();
		expect(w.connect('app', copy.id)).toBe('');
		expect(w.connect('writer', copy.id)).toBe('');
		run(w);
		const link = w.s.layout.cables.find((c) => c.to === copy.id && c.from === 'writer')!;
		w.toggle(link.id);
		w.toggle(link.id);
		run(w);
		expect(w.s.coldReaders[copy.id]).toBeDefined();
		run(w, 2);
		expect(w.s.coldReaders[copy.id]).toBeUndefined();
	});
	it('puts a durable short link on its assigned shard and resolves the same key after another writer goes down', () => {
		const w = new CityWorld();
		const n = w.build(w.s.layout.sites[0].id, 'writer', { x: 192, y: 352 })!;
		w.connect('app', n.id);
		w.s.policy.shards = 2;
		w.act('shorten');
		run(w);
		expect(w.s.latestShort?.writer).toBe(n.id);
		w.toggle('writer');
		w.act('redirect');
		run(w);
		expect(w.s.lastManual?.ok).toBe(true);
		expect(w.s.lastManual?.steps.join(' ')).toContain('Redirect resolved · ' + n.id + '/2');
	});
	it('does not charge a log replay twice, including multiple offsets for the same catalog URL', () => {
		const log: Stream = { next: 0, records: [] },
			index = consumer();
		append(log, 'crawl', 42, 1);
		append(log, 'crawl', 42, 1);
		append(log, 'click', 4, 2);
		consume(index, log, 8);
		index.offset = 0;
		consume(index, log, 8);
		expect(index).toMatchObject({ crawled: 1, duplicateUrls: 1, clicks: 1, replays: 3 });
	});
	it('restores a single-deck blueprint and places a saved factory on the running map', () => {
		const board = starter('connected'),
			w = CityWorld.load(JSON.stringify({ board }));
		expect(w.s.layout.sites).toHaveLength(1);
		w.act('read');
		run(w);
		expect(w.s.lastManual?.ok).toBe(true);
		const city = new CityWorld(),
			before = city.s.layout.units.length;
		expect(city.importPlatform(board, { x: 2432, y: 0 })).toBeDefined();
		expect(city.s.layout.units.length).toBe(before + board.nodes.length + 1);
		expect(new Set(city.s.layout.units.map((n) => n.id)).size).toBe(city.s.layout.units.length);
	});
	it('upgrades the old three-site starter to one platform and retains running work and added sites', () => {
		const w = multiSite(),
			core = w.s.layout.sites[0],
			edge = w.s.layout.sites[1],
			remote = w.s.layout.sites[2];
		const rename = (site: typeof core, id: string, name: string) => {
			for (const n of w.s.layout.units) if (n.site === site.id) n.site = id;
			site.id = id;
			site.name = name;
		};
		rename(core, 'old-core', 'Primary site');
		rename(edge, 'site-1', 'Public edge');
		rename(core, 'site-2', 'Primary site');
		rename(remote, 'site-3', 'Recovery site');
		w.s.layout.sites = [edge, core, remote];
		const extra = w.buildSite({ x: 5000, y: 512 })!;
		w.act('publish');
		const upgraded = CityWorld.load(w.save());
		expect(upgraded.s.layout.sites.map((s) => s.name)).toEqual(['Factory floor', extra.name]);
		expect(upgraded.s.layout.units.find((n) => n.id === 'writer')?.site).toBe('main-deck');
		run(upgraded);
		expect(upgraded.s.lastManual?.ok).toBe(true);
	});
	it('undoes construction while retaining completed customer work and unique installation IDs', () => {
		const w = new CityWorld(),
			before = structuredClone(w.s.layout);
		const added = w.buildSite({ x: 3008, y: 0 })!;
		w.act('publish');
		run(w);
		const version = w.s.dbs.writer.version;
		w.undoLayout(before);
		expect(w.s.layout.sites).toHaveLength(1);
		expect(w.s.dbs.writer.version).toBe(version);
		expect(w.buildSite({ x: 3008, y: 0 })?.id).not.toBe(added.id);
	});
	it('does not require new fields on previous single-deck boards', () => {
		const board = starter('connected'),
			layout = singleSite(board);
		expect(layout.sites).toHaveLength(1);
		expect(layout.cables).toHaveLength(board.links.length);
		expect(layout.units.every((n) => Object.hasOwn(equipment, n.role))).toBe(true);
	});
});

describe('live city access decisions', () => {
	it('uses each listing persisted owner to decide which merchant can commit', () => {
		const w = new CityWorld();
		w.runAccess('price', 'owner');
		run(w);
		expect(w.s.dbs.writer.catalog!['crater-map'].price).toBe(26);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'allowed', impact: 'price-change', replied: true });
		w.runAccess('price', 'merchant');
		run(w);
		expect(w.s.dbs.writer.catalog!['crater-map'].price).toBe(26);
		expect(w.s.lastManual?.units).toEqual(['fiber', 'gateway', 'app', 'writer']);
		expect(w.s.lastManual?.access).toMatchObject({
			outcome: 'correct-refusal', decision: 'forbidden', replied: true,
		});
		expect(w.monitorSnapshot().metrics.slice(0, 3)).toMatchObject([
			{ id: 'access-promise', value: 2 },
			{ id: 'access-affected', value: 0 },
			{ id: 'live-health', value: 'Serving' },
		]);
		const restored = CityWorld.load(w.save());
		restored.runAccess('price', 'merchant', { listing: 'moon-poster' });
		run(restored);
		expect(restored.s.dbs.writer.catalog!['moon-poster'].price).toBe(21);
		expect(restored.s.lastManual?.access).toMatchObject({ outcome: 'allowed', ownerId: 'market-south' });
	});

	it('counts an unauthorized commit before the reply fails and preserves its settings and outcome through reload', () => {
		const w = new CityWorld();
		w.setAccessRule('app', 'price', 'merchant');
		w.runAccess('price', 'merchant', { at: 885 });
		run(w);
		expect(w.s.dbs.writer.catalog!['crater-map'].price).toBe(26);
		expect(w.s.access.priceChanges).toBe(1);
		expect(w.monitorSnapshot().bulletin).toMatchObject({ critical: true, message: 'Unauthorized price committed' });

		const resumed = CityWorld.load(w.save());
		const line = resumed.s.layout.cables.find(cable => cable.from === 'fiber')!;
		resumed.toggle(line.id);
		run(resumed);
		expect(resumed.s.lastManual?.detail).toContain('Acknowledgement lost after commit');
		expect(resumed.s.lastManual?.access).toMatchObject({ outcome: 'violation', replied: false });
		expect(resumed.s.access.priceChanges).toBe(1);
		expect(resumed.accessRule('app', 'price')).toBe('merchant');
		expect(resumed.monitorSnapshot().history.some(item => item.critical && !item.resolved)).toBe(true);

		resumed.toggle(line.id);
		resumed.setAccessRule('app', 'price', 'merchant-owner');
		resumed.runAccess('price', 'merchant');
		run(resumed);
		expect(resumed.monitorSnapshot().history.find(item => item.key.startsWith('access-violation/')))
			.toMatchObject({
				message: 'A restricted request was refused',
				resolved: true,
				target: 'access/' + resumed.s.lastManual!.id,
			});
	});

	it('authorizes every member preview before the warm cache can serve it', () => {
		const w = new CityWorld();
		run(w, 4);
		w.runAccess('preview', 'member');
		run(w);
		expect(w.s.lastManual?.units).toContain('object');
		expect(w.s.access.previews.cache.store).toBe('object');
		w.runAccess('preview', 'expired');
		run(w);
		expect(w.s.lastManual?.units).not.toContain('cache');
		expect(w.s.lastManual?.access).toMatchObject({
			outcome: 'correct-refusal', decision: 'reauthentication-required', replied: true,
		});

		w.setCacheBeforeAccess('app', true);
		w.runAccess('preview', 'guest');
		run(w);
		expect(w.s.lastManual?.units).toEqual(['fiber', 'gateway', 'app', 'cache']);
		expect(w.s.lastManual?.access).toMatchObject({
			outcome: 'violation', impact: 'protected-read', replied: true,
		});
		expect(w.s.access.exposures).toBe(1);
	});

	it('serves only a public release for a signed-out visitor on a cold cache and permits the renewed member', () => {
		const w = new CityWorld();
		run(w, 4);
		w.setCacheBeforeAccess('app', true);
		w.runAccess('preview', 'guest');
		run(w);
		expect(w.s.lastManual?.units).toEqual(['fiber', 'gateway', 'app', 'cache']);
		expect(w.s.lastManual?.steps.join(' ')).toContain('Public release page');
		expect(w.s.lastManual?.steps.join(' ')).not.toContain('Private frame');
		w.runAccess('preview', 'expired');
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ decision: 'reauthentication-required' });
		w.runAccess('preview', 'member');
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'allowed', impact: 'protected-read' });
		expect(w.s.lastManual?.steps.join(' ')).toContain('Private frame');
	});

	it('records a private data exposure only after the caller receives the protected payload', () => {
		const w = new CityWorld();
		run(w, 4);
		w.runAccess('preview', 'member');
		run(w);
		w.setCacheBeforeAccess('app', true);
		w.runAccess('preview', 'guest', { at: w.s.time * 1000 + 986 });
		run(w);
		expect(w.s.access.exposures).toBe(0);
		w.toggle(w.s.layout.cables.find(cable => cable.from === 'fiber')!.id);
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'unavailable', replied: false });
		expect(w.s.access.exposures).toBe(0);
	});

	it('flags blanket denial when a public release and sign-in prompt were required', () => {
		const w = new CityWorld();
		w.setAccessRule('app', 'preview', 'deny');
		w.runAccess('preview', 'guest');
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'wrong-refusal', decision: 'forbidden' });
		expect(w.s.lastManual?.steps.join(' ')).not.toContain('Public release page');
	});

	it('requires a live reporting worker path and a dedicated identity even when public ingress is cut', () => {
		const w = new CityWorld();
		const ingress = w.s.layout.cables.find(cable => cable.from === 'fiber')!;
		const reporting = w.s.layout.cables.find(cable => cable.from === 'log' && cable.to === 'analytics')!;
		w.toggle(ingress.id);
		w.runAccess('report', 'reporter');
		run(w);
		expect(w.s.lastManual?.units).toEqual(['log', 'analytics']);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'allowed' });
		w.runAccess('report', 'owner');
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'correct-refusal' });

		w.toggle(reporting.id);
		w.runAccess('report', 'reporter');
		run(w);
		expect(w.s.lastManual?.access).toMatchObject({ outcome: 'unavailable' });
		expect(w.s.access.exposures).toBe(0);
		expect(w.monitorSnapshot().history.find(item => item.key === 'report-worker-path')).toMatchObject({
			resolved: false,
		});
		w.toggle(reporting.id);
		w.runAccess('report', 'reporter');
		run(w);
		expect(w.monitorSnapshot().history.find(item => item.key === 'report-worker-path')).toMatchObject({
			message: 'The reporting worker received its private report', resolved: true,
			target: 'access/' + w.s.lastManual!.id,
		});
	});

	it('migrates old saves without access fields and replays controls and pending probes from a checkpoint', () => {
		const w = new CityWorld();
		run(w, 2);
		const old = JSON.parse(w.save());
		delete old.access;
		delete old.accessSamples;
		delete old.publicIssues;
		delete old.publicHealth;
		delete old.reportDegraded;
		delete old.monitor;
		delete old.dbs.writer.catalog;
		const migrated = CityWorld.load(JSON.stringify(old));
		expect(migrated.s.time).toBe(w.s.time);
		expect(migrated.accessRule('app', 'preview')).toBe('member');
		migrated.setAccessRule('app', 'price', 'merchant');
		migrated.runAccess('price', 'merchant');
		const clone = CityWorld.load(migrated.save());
		run(clone);
		run(migrated);
		expect(clone.s).toEqual(migrated.s);
	});

	it('groups absent rack telemetry independently of evidence that live customers are affected', () => {
		const w = new CityWorld();
		run(w, 13);
		w.trackRackHealth([{ target: 'a/app', lastReport: null }, { target: 'b/app', lastReport: 0 }]);
		const unread = w.monitorSnapshot();
		expect(unread.history.filter(item => !item.resolved)).toMatchObject([
			{ key: 'rack-telemetry', message: '2 scenario bays have no recent report', target: 'a/app' },
		]);
		expect(unread.metrics.find(metric => metric.id === 'rack-reports')?.value).toBe(2);
		w.toggle(w.s.layout.cables.find(cable => cable.from === 'fiber')!.id);
		run(w);
		w.trackRackHealth([{ target: 'a/app', lastReport: w.s.time }, { target: 'b/app', lastReport: w.s.time }]);
		const history = w.monitorSnapshot().history;
		expect(history.find(item => item.key === 'rack-telemetry')?.resolved).toBe(true);
		expect(history.find(item => item.key === 'public-traffic')?.resolved).toBe(false);
	});
});

it('shows each render as a packet: waiting at the object store, on the cable to its worker, rendering there, and back', () => {
	const w = new CityWorld();
	w.s.policy.schedule = 'Arrival order';
	upload(w.s.objects.object);
	run(w, 2);
	const jobs = [...w.packets.stays.filter(stay => stay.kind === 'job'), ...w.packets.legs.filter(leg => leg.kind === 'job')];
	const [preview, hd] = [...new Set(jobs.map(entry => entry.id))].sort((a, b) => b - a);
	const of = (id: number) => [
		...w.packets.stays.filter(stay => stay.id === id).map(stay => [stay.node, stay.arrive, stay.end] as const),
		...w.packets.legs.filter(leg => leg.id === id).map(leg => [leg.cable, leg.t0, leg.t1] as const),
	].sort((a, b) => a[1] - b[1] || a[2] - b[2]);
	const out = w.net.path('object', 'worker')![0].latency, back = w.net.path('worker', 'object')![0].latency;
	expect(of(preview)).toEqual([['object', 0, 0], ['object>worker', 0, out], ['worker', out, 1000], ['worker>object', 1000, 1000 + back]]);
	// The one worker was busy for the first second, so the HD copy waited at the store until then.
	expect(of(hd)).toEqual([['object', 0, 1000], ['object>worker', 1000, 1000 + out], ['worker', 1000 + out, 2000]]);
	expect(w.s.objects.object).toMatchObject({ previews: 1, full: 0 });
	// A render whose worker goes offline starts over, and waits at the store again.
	w.toggle('worker');
	run(w);
	expect(w.packets.isQueued(hd)).toBe(true);
});

it('leaves the other physical render worker on schedule after either worker fails', () => {
	const original = new CityWorld();
	original.s.policy.schedule = 'HD first';
	const extra = original.build(original.s.layout.sites[0].id, 'worker', { x: 192, y: 352 })!;
	expect(original.connect('object', extra.id)).toBe('');
	expect(original.connect(extra.id, 'object')).toBe('');
	upload(original.s.objects.object);
	upload(original.s.objects.object);
	run(original);
	for (const failed of ['worker', extra.id]) {
		const trial = CityWorld.load(original.save());
		expect(trial.s.objects.object.jobs.some(job => job.worker === failed)).toBe(true);
		trial.toggle(failed);
		expect(trial.s.objects.object.jobs.filter(job => job.type === 'HD' && job.left === 3)).toHaveLength(1);
		run(trial, 3);
		expect(trial.s.objects.object.full).toBe(1);
	}
});

it('rolls a three-copy fleet without losing its ready capacity and supports an unchanged comparison', () => {
	const baseline = new CityWorld();
	const f = baseline.s.fleets.app;
	Object.assign(f, { min: 3, max: 3, auto: false });
	run(baseline, 10);
	const updated = CityWorld.load(baseline.save());
	updated.deploy('app', true);
	for (let i = 0; i < 15; i++) {
		run(updated);
		run(baseline);
		expect(updated.s.fleets.app.copies.filter(c => c.phase === 'ready').length).toBeGreaterThanOrEqual(3);
	}
	expect(updated.s.fleets.app.copies.map(c => c.revision)).toEqual([2, 2, 2]);
	expect(baseline.s.fleets.app.copies.map(c => c.revision)).toEqual([1, 1, 1]);
	expect(updated.s.offered).toBe(baseline.s.offered);
	const rejected = CityWorld.load(baseline.save());
	rejected.deploy('app', false);
	run(rejected, 12);
	expect(rejected.s.fleets.app.copies.filter(c => c.phase === 'ready').map(c => c.revision)).toEqual([1, 1, 1]);
});

it('indexes deletions through replay and restores the selected generation of the original dataset', () => {
	const w = new CityWorld();
	run(w, 4);
	const saved = w.s.snapshots.backup[0];
	const write = w.s.layout.cables.find(c => c.from === 'app' && c.to === 'writer')!;
	w.toggle(write.id);
	w.deleteHeadline('writer');
	run(w, 10);
	expect(w.s.snapshots.backup[0].data.deleted).toBe(true);
	expect(w.replayEvents('index')).toBe(true);
	w.act('search');
	run(w, 3);
	expect(w.s.lastManual?.steps.join(' ')).toContain('Headline deleted');
	const unrelated = w.build(w.s.layout.sites[0].id, 'writer', { x: 192, y: 352 })!;
	w.removeCable(w.s.layout.cables.find(c => c.from === 'backup' && c.to === 'writer')!.id);
	expect(w.connect('backup', unrelated.id)).toBe('');
	expect(w.captureBackup('backup', saved.at)).toBe(false);
	w.removeCable(w.s.layout.cables.find(c => c.from === 'backup' && c.to === unrelated.id)!.id);
	expect(w.connect('backup', 'writer')).toBe('');
	expect(w.captureBackup('backup', saved.at)).toBe(true);
	expect(w.s.lastRecovery).toMatchObject({source: 'writer', at: saved.at, deleted: false});
	run(w, 2);
	expect(w.s.consumers.index.deleted).toBe(false);
	expect(w.s.consumers.index.version).toBe(saved.data.version);
});

it('keeps cached redirects countable while the writer is down and isolates producer buffers', () => {
	const w = new CityWorld();
	w.s.policy.edge = true;
	w.act('redirect');
	run(w, 2);
	w.toggle('writer');
	const produced = w.s.clicksProduced;
	w.act('redirect');
	run(w);
	expect(w.s.lastManual?.ok).toBe(true);
	expect(w.s.lastManual?.steps).toContain('Edge returned a cached redirect.');
	expect(w.s.clicksProduced).toBeGreaterThan(produced);
	const origin = w.s.layout.cables.find(c => c.from === 'writer' && c.to === 'log')!;
	w.toggle(origin.id);
	w.s.outbox = Array.from({length: 256}, (_, value) => ({from:'writer', kind:'click', value}));
	const counted = w.s.consumers.analytics.clicks;
	w.act('redirect');
	run(w, 2);
	expect(w.s.outbox.filter(event => event.from === 'writer')).toHaveLength(256);
	expect(w.s.consumers.analytics.clicks).toBeGreaterThan(counted);
});

it('keeps replies to pre-fault requests outside the fault cohort', () => {
	const w = new CityWorld();
	run(w, 2);
	for (let i = 0; i < 8; i++) w.act('read');
	expect(w.tripTarget('worker')).toBe(true);
	run(w);
	expect(w.s.drillWindow).toMatchObject({arrivals: 4, replies: 4});
});

it('imports copy count, writer selection, read split, cache lifetime and reply policy', () => {
	const board = starter('connected');
	const app = board.nodes.find(n => n.id === 'app1')!;
	app.level = 3;
	app.writerId = 'db1';
	board.replicaShare = 25;
	board.links[0][3] = 'block';
	const w = CityWorld.fromBoard(board);
	expect(w.net.units.get(app.id)).toMatchObject({writerId:'db1', replicaShare:25});
	expect(w.s.fleets[app.id]).toMatchObject({min:3,reserved:3});
	expect(w.s.fleets[app.id].copies).toHaveLength(3);
	expect(w.s.layout.cables[0].blocksReply).toBe(true);
});

it('delivers a gateway refusal through the return path before counting it as an HTTP response', () => {
	const base = new CityWorld();
	base.s.policy.redirectLimitPerSecond = 0;
	const cut = CityWorld.load(base.save());
	cut.s.layout.cables.find(c => c.from === 'fiber')!.blocksReply = true;
	for (const w of [base, cut]) {
		w.act('redirect');
		run(w);
		expect(w.s.rateLimited).toBeGreaterThan(0);
		expect(w.s.lastManual?.ok).toBe(false);
	}
	expect(base.s.lastManual?.detail).toContain('429');
	expect(base.s.lastManual?.steps.some(step => step.startsWith('Reply ·'))).toBe(true);
	expect(cut.s.lastManual?.detail).toBe('Return path unavailable.');
});

it('fences a powered former writer when its replication link is isolated', () => {
	const w = new CityWorld();
	run(w, 4);
	const peerCable = w.s.layout.cables.find(c => c.from === 'writer' && c.to === 'reader')!;
	w.toggle(peerCable.id);
	expect(w.net.up('writer')).toBe(true);
	expect(w.promote('reader')).toBe(true);
	expect(w.net.units.get('writer')?.role).toBe('reader');
	expect(w.s.dbs.reader.dataset).toBe('writer');
	w.act('publish');
	run(w, 2);
	expect(w.s.lastManual?.ok).toBe(true);
	expect(w.s.headlineDataset).toBe('writer');
});
