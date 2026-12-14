import { classArrivals } from '../../factory/workload';
import { solve } from './lab-solutions';
import { starterInstallation } from '../workshop-design';
import { findChapter } from '../chapters';
import { describe, expect, it } from 'vitest';
import { attach, install, makeInstallation, type Installation } from '../equipment';
import { measure } from '../runtime';
import { videoActById } from '../video-acts';
import { installedMission } from '../workshop-run';

/** Public fiber → `apps` Node.js servers (behind NGINX when there are two) → PostgreSQL and S3. */
function site(appLevel: number, apps = 1, stores: { db?: boolean; object?: boolean; cache?: boolean } = {}) {
	const b = makeInstallation();
	const fiber = install(b, 'fiber', 0, 0);
	const entry = apps > 1 ? install(b, 'gateway', 50, 0) : undefined;
	if (entry) attach(b, fiber, entry);
	const db = stores.db === false ? undefined : install(b, 'db', 200, 0);
	const s3 = stores.object === false ? undefined : install(b, 'object', 200, 100);
	const cache = stores.cache ? install(b, 'cache', 150, 50) : undefined;
	for (let i = 0; i < apps; i++) {
		const app = install(b, 'app', 100, i * 50);
		app.level = appLevel;
		attach(b, entry ?? fiber, app);
		if (db) attach(b, app, db);
		if (s3) attach(b, app, s3);
		if (cache && db) { attach(b, app, cache); attach(b, cache, db); }
	}
	return b;
}
const run = (id: string, board: Installation) => measure(installedMission(id, board), {}, 7143);

/** The first design's site with uploads queued in RabbitMQ for `encoders` FFmpeg machines at `level`. */
function queued(appLevel: number, encoders: number, level: number) {
	const b = site(appLevel);
	const app = b.nodes.find(n => n.tool === 'app')!, s3 = b.nodes.find(n => n.tool === 'object')!;
	const queue = install(b, 'queue', 150, 150);
	attach(b, app, queue);
	for (let i = 0; i < encoders; i++) {
		const encode = install(b, 'encode', 200, 200 + i * 40);
		encode.level = level;
		attach(b, queue, encode);
		attach(b, encode, s3);
	}
	return b;
}

describe('Make a video site · First design', () => {
	const id = 'video-first-design';
	it('fails on the starting floor: Node.js has nowhere to keep pages or files', () => {
		const result = run(id, site(1, 1, { db: false, object: false }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Failed requests (%)']).toBe(100);
	});
	it('needs S3 for segments and uploads', () => {
		const result = run(id, site(1, 1, { object: false }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Uploads failed']).toBeGreaterThan(0);
	});
	it('queues watch pages behind transcoding on one small Node.js, which a cache does not fix', () => {
		for (const board of [site(1), site(1, 1, { cache: true })]) {
			const result = run(id, board);
			expect(result.passed).toBe(false);
			expect(result.metrics['Watch page p95 (ms)']).toBeGreaterThan(200);
			expect(result.metrics['Failed requests (%)']).toBe(0);
		}
	});
	it('passes with a larger Node.js or two behind a load balancer, within the budget', () => {
		for (const board of [site(2), site(1, 2)]) {
			const result = run(id, board);
			expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
			expect(result.metrics['Hourly cost ($/hr)']).toBeLessThanOrEqual(videoActById.get(id)!.budget);
		}
	});
	it('bills S3 egress on top of the machines, so the largest Node.js runs over budget', () => {
		const result = run(id, site(3));
		expect(result.metrics['Watch page p95 (ms)']).toBeLessThanOrEqual(200);
		expect(result.metrics['Storage egress ($/hr)']).toBeGreaterThan(12);
		expect(result.passed).toBe(false);
	});
});

describe('Make a video site · Uploads back up', () => {
	const id = 'video-uploads';
	it('starts from the first design, where transcoding on Node.js turns viewers away', () => {
		const result = run(id, site(2));
		expect(result.passed).toBe(false);
		expect(result.metrics['Failed requests (%)']).toBeGreaterThan(20);
	});
	it('does not pass by making Node.js bigger: 4× still keeps pages waiting behind transcodes', () => {
		const result = run(id, site(4));
		expect(result.passed).toBe(false);
		expect(result.metrics['Watch page p95 (ms)']).toBeGreaterThan(200);
	});
	it('collects jobs forever in a queue with no workers', () => {
		const result = run(id, queued(2, 0, 1));
		expect(result.passed).toBe(false);
		expect(result.metrics['Uploads ready to play']).toBe(0);
		expect(result.metrics['Upload reply p95 (ms)']).toBeLessThan(100);
	});
	it('falls behind with two FFmpeg slots for three clips a second', () => {
		const result = run(id, queued(1, 1, 1));
		expect(result.passed).toBe(false);
		expect(result.metrics['Uploads still processing']).toBeGreaterThan(5);
	});
	it('passes with four FFmpeg slots, on one machine or two, and a 1× Node.js', () => {
		for (const board of [queued(1, 1, 2), queued(1, 2, 1)]) {
			const result = run(id, board);
			expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
			expect(result.metrics['Upload reply p95 (ms)']).toBeLessThan(100);
		}
	});
	it('runs over budget when Node.js stays at 2× after the queue takes the transcodes', () => {
		const result = run(id, queued(2, 1, 2));
		expect(result.metrics['Hourly cost ($/hr)']).toBeGreaterThan(56);
		expect(result.passed).toBe(false);
	});
});

describe('Make a video site · A video goes viral', () => {
	const id = 'video-viral';
	const starter = () => starterInstallation(findChapter('video-site')!, id);
	const tool = (b: Installation, t: string) => b.nodes.find(n => n.tool === t)!;
	/** The upload design, with Node.js at `level`, a CDN in front, and Redis before PostgreSQL, as asked. */
	function viral(o: { level: number; cdn?: boolean; redis?: boolean; db?: number }) {
		const b = starter();
		const fiber = tool(b, 'fiber'), app = tool(b, 'app'), db = tool(b, 'db');
		app.level = o.level;
		if (o.db) db.level = o.db;
		if (o.cdn) {
			const cdn = install(b, 'cdn', 150, 100);
			b.links = b.links.filter(([from, to]) => !(from === fiber.id && to === app.id));
			attach(b, fiber, cdn);
			attach(b, cdn, app);
		}
		if (o.redis) {
			const cache = install(b, 'cache', 300, 300);
			attach(b, app, cache);
			attach(b, cache, db);
		}
		return b;
	}
	it('starts from the upload design, which the rush overwhelms', () => {
		expect(run(id, starter()).metrics['Failed requests (%)']).toBeGreaterThan(50);
	});
	it('needs both copies: Cloudflare alone leaves watch pages on PostgreSQL', () => {
		const result = run(id, viral({ level: 2, cdn: true }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Segment p95 (ms)']).toBeLessThan(300);
		expect(result.metrics['Watch page p95 (ms)']).toBeGreaterThan(200);
	});
	it('passes with Cloudflare, Redis and Node.js at 2×, and cuts egress', () => {
		const result = run(id, viral({ level: 2, cdn: true, redis: true }));
		expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
		expect(result.metrics['Storage egress ($/hr)']).toBeLessThan(10);
	});
	it('runs over budget with a 3× PostgreSQL instead of Redis', () => {
		const result = run(id, viral({ level: 2, cdn: true, db: 3 }));
		expect(result.metrics['Hourly cost ($/hr)']).toBeGreaterThan(70);
		expect(result.passed).toBe(false);
	});
});

describe('Make a video site · Counting views', () => {
	const id = 'video-views';
	const starter = () => starterInstallation(findChapter('video-site')!, id);
	const tool = (b: Installation, t: string) => b.nodes.find(n => n.tool === t)!;
	function counted(o: { report?: boolean; db?: number }) {
		const b = starter();
		if (o.db) tool(b, 'db').level = o.db;
		if (o.report !== undefined) {
			const log = install(b, 'log', 500, 400);
			attach(b, tool(b, 'app'), log);
			if (o.report) attach(b, log, install(b, 'report', 600, 400));
		}
		return b;
	}
	it('times out views on the bread video’s row lock when PostgreSQL counts them', () => {
		const result = run(id, starter());
		expect(result.passed).toBe(false);
		expect(result.metrics['Failed requests (%)']).toBeGreaterThan(20);
		expect(JSON.stringify(result.evidence)).toContain('row lock on video 0');
	});
	it('still fails with a 3× PostgreSQL, which also runs over budget', () => {
		const result = run(id, counted({ db: 3 }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Failed requests (%)']).toBeGreaterThan(1);
		expect(result.metrics['Hourly cost ($/hr)']).toBeGreaterThan(85);
	});
	it('never counts a view when nothing reads Kafka', () => {
		const result = run(id, counted({ report: false }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Views counted']).toBe(0);
	});
	it('passes with Kafka batching into ClickHouse, counts a second or two behind', () => {
		const result = run(id, counted({ report: true }));
		expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
		expect(result.metrics['View count delay (s)']).toBeLessThanOrEqual(2);
	});
});

describe('Make a video site · Zone drill', () => {
	const id = 'video-zone-failure';
	const starter = () => starterInstallation(findChapter('video-site')!, id);
	const tool = (b: Installation, t: string) => b.nodes.find(n => n.tool === t)!;
	/** The counting design with a Node.js in Site B cabled like the first, and optionally a replica and Redis there. */
	function twoSites(o: { replica?: number; cacheB?: boolean; secondApp?: boolean }) {
		const b = starter();
		const app = tool(b, 'app'), db = tool(b, 'db'), cdn = tool(b, 'cdn');
		if (o.secondApp !== false) {
			const two = install(b, 'app', 300, 400);
			two.settings.site = 'Site B';
			two.level = app.level;
			attach(b, cdn, two);
			for (const [, to] of b.links.filter(([from]) => from === app.id)) attach(b, two, b.nodes.find(n => n.id === to)!);
		}
		if (o.replica) {
			const replica = install(b, 'replica', 500, 400);
			replica.settings.site = 'Site B';
			replica.level = o.replica;
			attach(b, db, replica);
			for (const node of b.nodes.filter(n => n.tool === 'app')) attach(b, node, replica);
		}
		if (o.cacheB) {
			const cache = install(b, 'cache', 500, 500);
			cache.settings.site = 'Site B';
			for (const node of b.nodes.filter(n => n.tool === 'app')) attach(b, node, cache);
		}
		return b;
	}
	it('goes dark in each outage when everything sits in one site, whichever it is', () => {
		const onlyA = run(id, starter());
		const allB = starter();
		for (const node of allB.nodes) node.settings.site = 'Site B';
		for (const result of [onlyA, run(id, allB)]) {
			expect(result.passed).toBe(false);
			expect(result.metrics['Failed requests (%)']).toBeGreaterThan(10);
		}
	});
	it('still loses watch pages with a second Node.js but no replica', () => {
		const result = run(id, twoSites({}));
		expect(result.passed).toBe(false);
		expect(JSON.stringify(result.evidence)).toContain('PostgreSQL was offline');
	});
	it('swamps a 1× replica once Site A’s Redis is dark', () => {
		const result = run(id, twoSites({ replica: 1 }));
		expect(result.passed).toBe(false);
		expect(result.metrics['Watch page p95 (ms)']).toBeGreaterThan(300);
	});
	it('passes with a replica and Redis in Site B, or a 3× replica, on both seeds', () => {
		for (const board of [twoSites({ replica: 1, cacheB: true }), twoSites({ replica: 3 })])
			for (const seed of [7143, 4919]) {
				const result = measure(installedMission(id, board), {}, seed);
				expect(result.passed, seed + ' ' + JSON.stringify(result.metrics)).toBe(true);
			}
	});
});

describe('Make a video site · Final review', () => {
	const id = 'video-debrief';
	const starter = () => starterInstallation(findChapter('video-site')!, id);
	it('passes on both seeds with every earlier reference design and grades it on the scorecard', () => {
		for (const seed of [7143, 4919]) {
			const result = measure(installedMission(id, starter()), {}, seed);
			expect(result.passed, JSON.stringify(result.metrics)).toBe(true);
			const card = result.evidence?.find(table => table.title === 'Interview scorecard');
			expect(card?.rows.map(row => row[0])).toEqual(['Watching', 'Uploads', 'View counts', 'Zone failure', 'Cost']);
			expect(card?.rows.every(row => row[2] !== 'Misses')).toBe(true);
		}
	});
	it('misses the zone failure area without the Site B copies', () => {
		const board = starter();
		const gone = new Set(board.nodes.filter(n => n.settings.site === 'Site B').map(n => n.id));
		board.nodes = board.nodes.filter(n => !gone.has(n.id));
		board.links = board.links.filter(([from, to]) => !gone.has(from) && !gone.has(to));
		const result = run(id, board);
		expect(result.passed).toBe(false);
		const card = result.evidence?.find(table => table.title === 'Interview scorecard');
		expect(card?.rows.find(row => row[0] === 'Zone failure')?.[2]).toBe('Misses');
	});
});

describe('video tutorial replay', () => {
	const chapter = findChapter('video-site')!;
	it.each(['video-uploads', 'video-viral', 'video-views'])('previews the three %s waves and preserves total demand', id => {
		const act = videoActById.get(id)!;
		const board = starterInstallation(chapter, id);
		const mission = installedMission(id, board);
		const times = mission.start({}, 7143).planned?.map(event => event.at);
		expect(times).toEqual([3, 10, 18]);
		const averages = new Map([['upload', 3], ['page', 120], ['segment', 180], ['view', 120]]);
		for (const request of act.classes.filter(c => c.rushes)) {
			const counts = Array.from({ length: act.seconds }, (_, i) => classArrivals(request, i));
			expect(counts.reduce((a, b) => a + b)).toBe(averages.get(request.id)! * act.seconds);
			expect(counts.flatMap((n, i) => i && n > counts[i - 1] ? [i] : [])).toEqual(times);
		}
		solve(id, board);
		for (const seed of [7143, 4919]) expect(measure(installedMission(id, board), {}, seed).passed).toBe(true);
	});

	it('accepts the larger replica through the final review with no second cache', () => {
		const board = starterInstallation(chapter, 'video-debrief');
		const cache = board.nodes.find(n => n.tool === 'cache' && n.settings.site === 'Site B')!;
		board.nodes = board.nodes.filter(n => n !== cache);
		board.links = board.links.filter(([from, to]) => from !== cache.id && to !== cache.id);
		board.nodes.find(n => n.tool === 'replica')!.level = 3;
		for (const id of ['video-zone-failure', 'video-debrief']) {
			const mission = installedMission(id, board);
			expect(mission.start({}, 7143).planned?.map(e => e.at)).toEqual(id === 'video-debrief' ? [8, 14, 20, 26] : [6, 12, 16, 22]);
			for (const seed of [7143, 4919]) expect(measure(mission, {}, seed).passed).toBe(true);
		}
	});
});
