import { describe, expect, it } from 'vitest';
import { chapters } from '../chapters';
import { attach, install, installSqlite, type Installation } from '../equipment';
import { currentObjectiveIndex, guidedScripts, type GuideContext } from '../guided-scripts';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { measure } from '../runtime';
import { recipeControl } from '../workshop-design';

const script = guidedScripts['embedded-store'];
const guestbook = chapters.find(chapter => chapter.workloads.includes('embedded-store'))!;
const current = (context: GuideContext) => script.objectives[currentObjectiveIndex(script, context)]?.id ?? 'complete';
const app = (board: Installation) => board.nodes.find(node => node.tool === 'app')!;
const removeDatabases = (board: Installation) => {
	const gone = new Set(board.nodes.filter(node => node.kind === 'primary').map(node => node.id));
	board.nodes = board.nodes.filter(node => !gone.has(node.id));
	board.links = board.links.filter(([from, to]) => !gone.has(from) && !gone.has(to));
};

describe('guestbook guided script', () => {
	it('walks the starter board through each objective in order', () => {
		const board = starterInstallation(guestbook, 'embedded-store');
		expect(current({ board, looked: false, passed: false, metrics: {} })).toBe('look');
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('add-sqlite');
		installSqlite(app(board));
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('bind-sqlite');
		app(board).settings.destination = 'Embedded SQLite';
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('remove-postgres');
		removeDatabases(board);
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('measure');
		expect(current({ board, looked: true, passed: true, metrics: {} })).toBe('complete');
	});

	it('does not count the binding until a SQLite file exists', () => {
		const board = starterInstallation(guestbook, 'embedded-store');
		app(board).settings.destination = 'Embedded SQLite';
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('add-sqlite');
		installSqlite(app(board));
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('remove-postgres');
	});

	it('treats any standalone database as a server to retire, matching the grader', () => {
		const board = starterInstallation(guestbook, 'embedded-store');
		installSqlite(app(board));
		app(board).settings.destination = 'Embedded SQLite';
		removeDatabases(board);
		const mysql = install(board, 'mysql', 500, 210);
		const step = script.objectives.find(objective => objective.id === 'remove-postgres')!;
		expect(current({ board, looked: true, passed: false, metrics: {} })).toBe('remove-postgres');
		expect(step.cue.kind === 'inspect' && step.cue.station(board)?.id).toBe(mysql.id);
	});

	it('places the starter fiber on the deck edge', () => {
		const board = starterInstallation(guestbook, 'embedded-store');
		expect(board.nodes.find(node => node.tool === 'fiber')?.x).toBe(0);
	});
});

describe('catalog guided scripts', () => {
	const catalog = chapters.find(chapter => chapter.id === 'catalog')!;
	const step = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};

	it('rehearses the launch before scaling the primary', () => {
		const board = starterInstallation(catalog, 'primary-capacity');
		const at = (looked: boolean, metrics: Record<string, number>, passed = false) => step('primary-capacity', { board, looked, passed, metrics });
		expect(at(false, {})).toBe('look');
		expect(at(true, {})).toBe('rehearse');
		expect(at(true, { 'Timely reads (%)': 0.7 })).toBe('scale-database');
		board.nodes.find(node => node.kind === 'primary')!.level = 2;
		expect(at(true, { 'Timely reads (%)': 0.7 })).toBe('measure');
		expect(at(true, { 'Timely reads (%)': 100 }, true)).toBe('complete');
	});

	it('routes every query through PgBouncer before tuning it', () => {
		const board = starterInstallation(catalog, 'connection-pool');
		const at = (metrics: Record<string, number> = {}, passed = false) => step('connection-pool', { board, looked: true, passed, metrics });
		const app = board.nodes.find(node => node.tool === 'app')!;
		const db = board.nodes.find(node => node.kind === 'primary')!;
		expect(at()).toBe('add-pool');
		const pool = install(board, 'pool', 400, 300);
		expect(at()).toBe('app-to-pool');
		attach(board, app, pool);
		expect(at()).toBe('pool-to-database');
		attach(board, pool, db);
		expect(at()).toBe('retire-direct');
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		expect(at()).toBe('first-burst');
		expect(at({ 'Timely reads (%)': 2.8 })).toBe('tune-pool');
		pool.settings.connections = '10';
		expect(at({ 'Timely reads (%)': 2.8 })).toBe('measure');
		expect(at({ 'Timely reads (%)': 98 }, true)).toBe('complete');
	});

	it('explains why a failed launch rehearsal missed', () => {
		const coach = guidedScripts['primary-capacity'].coach!;
		const board = starterInstallation(catalog, 'primary-capacity');
		const titles = (metrics: Record<string, number>) => coach({ board, looked: true, passed: false, metrics })?.map(page => page.title);
		const slow = { 'Timely reads (%)': 4, 'Installed lease ($/hr)': 33 };
		expect(titles(slow)).toEqual(['Not quite: PostgreSQL is still the bottleneck']);
		const cache = install(board, 'cache', 300, 300);
		attach(board, board.nodes.find(node => node.tool === 'app')!, cache);
		expect(titles(slow)).toEqual(['Not quite: Redis rarely had the page']);
		board.nodes.find(node => node.kind === 'primary')!.level = 4;
		expect(titles({ 'Timely reads (%)': 100, 'Installed lease ($/hr)': 69 })).toEqual(['Not quite: over budget']);
	});

	it('coaches the flash sale from the measured run', () => {
		const board = starterInstallation(catalog, 'connection-pool');
		const app = board.nodes.find(node => node.tool === 'app')!, db = board.nodes.find(node => node.kind === 'primary')!;
		const pool = install(board, 'pool', 400, 300);
		attach(board, app, pool);
		attach(board, pool, db);
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		const rehearse = (): GuideContext => {
			const result = measure(installedMission('connection-pool', board), {}, 7143);
			return { board, looked: true, passed: result.passed, metrics: result.metrics };
		};
		const coach = guidedScripts['connection-pool'].coach!;
		expect(coach(rehearse())?.[0].title).toBe('Not quite: PgBouncer let 20 through');
		pool.settings.connections = '10';
		const passed = rehearse();
		expect(passed.passed).toBe(true);
		expect(guidedScripts['connection-pool'].debrief!(passed)).toContain('never had more than 10 busy connections');
	});

	it('explains that Redis never fetches from the database itself', () => {
		const board = starterInstallation(catalog, 'primary-capacity');
		const app = board.nodes.find(node => node.tool === 'app')!, db = board.nodes.find(node => node.kind === 'primary')!;
		const cache = install(board, 'cache', 300, 300);
		attach(board, app, cache);
		attach(board, cache, db);
		board.links = board.links.filter(([from, to]) => from !== app.id || to !== db.id);
		const [page] = guidedScripts['primary-capacity'].coach!({ board, looked: true, passed: false, metrics: { 'Timely reads (%)': 0 } })!;
		expect(page.title).toBe('Not quite: Redis cannot fetch from PostgreSQL');
	});

	it('notes extra equipment on a passing launch', () => {
		const board = starterInstallation(catalog, 'primary-capacity');
		const debrief = guidedScripts['primary-capacity'].debrief!;
		const context = (metrics: Record<string, number>) => ({ board, looked: true, passed: true, metrics });
		expect(debrief(context({ 'Installed lease ($/hr)': 40 }))).toBeUndefined();
		attach(board, board.nodes.find(node => node.tool === 'app')!, install(board, 'cache', 300, 300));
		expect(debrief(context({ 'Installed lease ($/hr)': 45 }))).toContain('removing Redis would save $5/hr');
	});
});

describe('Midnight Drop guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'midnight-drop')!;
	const apps = (board: Installation) => board.nodes.filter(node => node.tool === 'app');
	const db = (board: Installation) => board.nodes.find(node => node.tool === 'db')!;
	function pool(board: Installation, connections?: string) {
		const bouncer = install(board, 'pool', 664, 370);
		if (connections) bouncer.settings.connections = connections;
		for (const node of apps(board)) {
			board.links = board.links.filter(([from, to]) => from !== node.id || to !== db(board).id);
			attach(board, node, bouncer);
		}
		attach(board, bouncer, db(board));
	}
	function redis(board: Installation) {
		const cache = install(board, 'cache', 300, 400);
		for (const node of apps(board)) attach(board, node, cache);
	}
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics };
	}
	const titles = (id: string, board: Installation) => guidedScripts[id].coach?.(rehearse(id, board))?.map(page => page.title);

	it('routes both apps through PgBouncer before the final rehearsal', () => {
		const midnight = guidedScripts['wide-surge'];
		const at = (context: GuideContext) => midnight.objectives[currentObjectiveIndex(midnight, context)]?.id ?? 'complete';
		const board = starterInstallation(chapter, 'wide-surge');
		const context = { board, looked: true, passed: false, metrics: { 'Timely reads (%)': 3 } };
		expect(at(context)).toBe('add-pool');
		const bouncer = install(board, 'pool', 664, 370);
		attach(board, bouncer, db(board));
		expect(at(context)).toBe('apps-to-pool');
		for (const node of apps(board)) attach(board, node, bouncer);
		expect(at(context)).toBe('retire-direct');
		board.links = board.links.filter(([from, to]) => !(to === db(board).id && apps(board).some(node => node.id === from)));
		expect(at(context)).toBe('measure');
	});

	it('explains each wrong turn on the midnight board', () => {
		expect(titles('wide-surge', starterInstallation(chapter, 'wide-surge'))).toEqual(['Not quite: PostgreSQL refused 1123 connections']);
		const raised = starterInstallation(chapter, 'wide-surge');
		db(raised).settings.maxConnections = '200';
		expect(titles('wide-surge', raised)).toEqual(['Not quite: no refusals, still slow']);
		const cached = starterInstallation(chapter, 'wide-surge');
		redis(cached);
		expect(titles('wide-surge', cached)).toEqual(['Not quite: Redis rarely had the page']);
		const defaults = starterInstallation(chapter, 'wide-surge');
		pool(defaults);
		expect(titles('wide-surge', defaults)).toEqual(['Not quite: PgBouncer let too many through']);
		const bigger = starterInstallation(chapter, 'wide-surge');
		db(bigger).level = 3;
		expect(titles('wide-surge', bigger)).toEqual(['Not quite: over budget']);
		const sized = starterInstallation(chapter, 'wide-surge');
		pool(sized, '10');
		const passed = rehearse('wide-surge', sized);
		expect(passed.passed).toBe(true);
		expect(guidedScripts['wide-surge'].debrief?.(passed)).toContain('never had more than 10 connections');
	});

	it('sends the doorbuster rush to Redis once PgBouncer runs out of room', () => {
		const starter = starterInstallation(chapter, 'doorbusters');
		expect(titles('doorbusters', starter)).toEqual(['Not quite: PgBouncer’s line is too long']);
		const cached = starterInstallation(chapter, 'doorbusters');
		redis(cached);
		const passed = rehearse('doorbusters', cached);
		expect(passed.passed).toBe(true);
		expect(guidedScripts.doorbusters.debrief?.(passed)).toContain('Real sites usually run both');
	});
});

describe('festival poster guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'edge-cdn')!;
	const assets = recipeControl('edge-ticket', 'assets');
	const find = (board: Installation, tool: 'fiber' | 'app' | 'cdn') => board.nodes.find(node => node.tool === tool)!;
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};

	it('builds Cloudflare in front of the origin, then purges for the printed tickets', () => {
		const board = starterInstallation(chapter, 'edge-ticket');
		expect(board.nodes.map(node => node.tool).sort()).toEqual(['app', 'fiber']);
		expect(at('edge-ticket', { board, looked: false, passed: false, metrics: {} })).toBe('look');
		const first = rehearse('edge-ticket', board);
		expect(first.passed).toBe(false);
		expect(first.metrics['Fast replies within 100 ms']).toBe(0);
		expect(at('edge-ticket', first)).toBe('add-cdn');
		const cdn = install(board, 'cdn', 296, 370);
		expect(at('edge-ticket', rehearse('edge-ticket', board))).toBe('fiber-to-cdn');
		attach(board, find(board, 'fiber'), cdn);
		expect(at('edge-ticket', first)).toBe('cdn-to-app');
		attach(board, cdn, find(board, 'app'));
		// A pass-through Cloudflare still reaches the origin, so the run measures instead of failing to route.
		const passThrough = rehearse('edge-ticket', board);
		expect(at('edge-ticket', passThrough)).toBe('cache-on');
		expect(guidedScripts['edge-ticket'].coach!(passThrough)?.[0].title).toContain('still goes to Node.js');
		cdn.settings[assets] = 'CDN';
		expect(at('edge-ticket', passThrough)).toBe('retire-direct');
		board.links = board.links.filter(([from, to]) => from !== find(board, 'fiber').id || to !== find(board, 'app').id);
		const cached = rehearse('edge-ticket', board);
		expect(cached.passed).toBe(false);
		expect(at('edge-ticket', cached)).toBe('purge');
		expect(guidedScripts['edge-ticket'].coach!(cached)?.[0].title).toContain('old poster lingered');
		cdn.settings[assets] = 'CDN + versioned URLs';
		expect(guidedScripts['edge-ticket'].coach!(rehearse('edge-ticket', board))?.[0].title).toContain('poster-v1');
		cdn.settings[assets] = 'CDN + invalidate';
		const purged = rehearse('edge-ticket', board);
		expect(purged.passed).toBe(true);
		expect(at('edge-ticket', purged)).toBe('complete');
		expect(guidedScripts['edge-ticket'].debrief!(purged)).toContain('from a nearby copy');
	});

	it('switches the app to versioned URLs when the purge is a second too slow', () => {
		const board = starterInstallation(chapter, 'edge-ticket');
		const cdn = install(board, 'cdn', 296, 370);
		attach(board, find(board, 'fiber'), cdn);
		attach(board, cdn, find(board, 'app'));
		board.links = board.links.filter(([from, to]) => from !== find(board, 'fiber').id || to !== find(board, 'app').id);
		cdn.settings[assets] = 'CDN + invalidate';
		expect(at('edge-cdn', { board, looked: true, passed: false, metrics: {} })).toBe('rehearse');
		const purge = rehearse('edge-cdn', board);
		expect(purge.passed).toBe(false);
		expect(at('edge-cdn', purge)).toBe('version');
		expect(guidedScripts['edge-cdn'].coach!(purge)?.[0].title).toBe('Not quite: one second too early');
		cdn.settings[assets] = 'CDN + versioned URLs';
		const versioned = rehearse('edge-cdn', board);
		expect(versioned.passed).toBe(true);
		expect(at('edge-cdn', versioned)).toBe('complete');
	});
});

describe('dispatch desk guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'dispatch')!;
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};
	const queue = (board: Installation) => board.nodes.find(node => node.tool === 'queue')!;
	const coachTitle = (id: string, context: GuideContext) => guidedScripts[id].coach!(context)?.[0].title;

	it('tries strict priority, sees routine parcels starve, then shares the workers', () => {
		const board = starterInstallation(chapter, 'priority-fairness');
		expect(at('priority-fairness', { board, looked: false, passed: false, metrics: {} })).toBe('look');
		const fifo = rehearse('priority-fairness', board);
		expect(fifo.metrics['Urgent scans within 2 s']).toBe(0);
		expect(at('priority-fairness', fifo)).toBe('priority');
		expect(coachTitle('priority-fairness', fifo)).toBe('Not quite: urgent parcels stuck in line');
		queue(board).settings.discipline = 'Strict priority';
		expect(at('priority-fairness', fifo)).toBe('prefer-urgent');
		expect(coachTitle('priority-fairness', rehearse('priority-fairness', board))).toContain('wrong parcels');
		queue(board).settings.preferred = 'urgent';
		const strict = rehearse('priority-fairness', board);
		expect(strict.passed).toBe(false);
		expect(at('priority-fairness', strict)).toBe('weighted');
		expect(coachTitle('priority-fairness', strict)).toBe('Not quite: routine parcels starved');
		queue(board).settings.discipline = 'Weighted 2:1';
		const weighted = rehearse('priority-fairness', board);
		expect(weighted.passed).toBe(true);
		expect(at('priority-fairness', weighted)).toBe('complete');
	});

	it('serializes every job, sees it run late, then orders by key', () => {
		const board = starterInstallation(chapter, 'keyed-order');
		const parallel = rehearse('keyed-order', board);
		expect(parallel.metrics['Premature shipments']).toBe(3);
		expect(at('keyed-order', parallel)).toBe('serial');
		expect(coachTitle('keyed-order', parallel)).toBe('Not quite: 3 shipped before reserved');
		queue(board).settings.ordering = 'One at a time';
		const serial = rehearse('keyed-order', board);
		expect(serial.passed).toBe(false);
		expect(at('keyed-order', serial)).toBe('per-key');
		expect(coachTitle('keyed-order', serial)).toBe('Not quite: safe, but slow');
		queue(board).settings.ordering = 'FIFO per key';
		const keyed = rehearse('keyed-order', board);
		expect(keyed.passed).toBe(true);
		expect(at('keyed-order', keyed)).toBe('complete');
	});
});

describe('public market guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'public-market')!;
	const filter = recipeControl('firewall-rules', 'filter');
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics, measured: structuredClone(board) };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};
	const coachTitle = (id: string, context: GuideContext) => guidedScripts[id].coach!(context)?.[0].title;
	const find = (board: Installation, tool: 'fiber' | 'gateway' | 'app' | 'db') => board.nodes.find(node => node.tool === tool)!;

	it('filters at NGINX, finds the side entrance, then closes it', () => {
		const board = starterInstallation(chapter, 'firewall-rules');
		const open = rehearse('firewall-rules', board);
		expect(open.metrics['Staff requests leaked']).toBe(2);
		expect(at('firewall-rules', open)).toBe('filter');
		expect(coachTitle('firewall-rules', open)).toBe('Not quite: payouts on the open internet');
		find(board, 'gateway').settings[filter] = 'Public routes only';
		expect(at('firewall-rules', open)).toBe('filtered-run');
		const gated = rehearse('firewall-rules', board);
		expect(gated.metrics['Staff requests leaked']).toBe(1);
		expect(at('firewall-rules', gated)).toBe('side-entrance');
		expect(coachTitle('firewall-rules', gated)).toBe('Not quite: a side entrance');
		board.links = board.links.filter(([from, to]) => from !== find(board, 'fiber').id || to !== find(board, 'app').id);
		const closed = rehearse('firewall-rules', board);
		expect(closed.passed).toBe(true);
		expect(at('firewall-rules', closed)).toBe('complete');
	});

	it('limits edits to the owner, then moves the ownership check into the write', () => {
		const board = starterInstallation(chapter, 'market-day-policy');
		const anyone = rehearse('market-day-policy', board);
		expect(anyone.passed).toBe(false);
		expect(at('market-day-policy', anyone)).toBe('owner');
		expect(coachTitle('market-day-policy', anyone)).toBe('Not quite: anyone can edit anything');
		find(board, 'app').settings.write = 'Listing owner';
		// The last run tested Anyone, so the owner-only replay is still to come.
		expect(at('market-day-policy', anyone)).toBe('owner-run');
		const admission = rehearse('market-day-policy', board);
		expect(admission.metrics['Former owner edits saved']).toBeGreaterThan(0);
		expect(at('market-day-policy', admission)).toBe('commit');
		expect(coachTitle('market-day-policy', admission)).toBe('Not quite: a check that went out of date');
		find(board, 'db').settings.ownershipCheck = 'At commit';
		const commit = rehearse('market-day-policy', board);
		expect(commit.passed).toBe(true);
		expect(at('market-day-policy', commit)).toBe('complete');
		find(board, 'app').settings.read = 'Signed-in users';
		expect(coachTitle('market-day-policy', rehearse('market-day-policy', board))).toBe('Not quite: guests could not browse');
	});
});

describe('app outages guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'app-outages')!;
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics, measured: structuredClone(board) };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};
	const coachTitle = (id: string, context: GuideContext) => guidedScripts[id].coach!(context)?.[0].title;
	const tool = (board: Installation, kind: 'gateway' | 'app' | 'db') => board.nodes.filter(node => node.tool === kind);

	it('walks maintenance night from one app to two', () => {
		const board = starterInstallation(chapter, 'lose-an-app');
		expect(at('lose-an-app', { board, looked: false, passed: false, metrics: {} })).toBe('look');
		expect(at('lose-an-app', { board, looked: true, passed: false, metrics: {} })).toBe('rehearse');
		const first = rehearse('lose-an-app', board);
		expect(first.passed).toBe(false);
		expect(at('lose-an-app', first)).toBe('add-app');
		expect(coachTitle('lose-an-app', first)).toBe('Not quite: still a single app');
		const second = install(board, 'app', 480, 370);
		expect(at('lose-an-app', first)).toBe('gateway-to-app');
		attach(board, tool(board, 'gateway')[0], second);
		expect(at('lose-an-app', first)).toBe('app-to-db');
		expect(coachTitle('lose-an-app', rehearse('lose-an-app', board))).toBe('Not quite: the new app cannot read the seats');
		attach(board, second, tool(board, 'db')[0]);
		expect(at('lose-an-app', first)).toBe('measure');
		const done = rehearse('lose-an-app', board);
		expect(done.passed).toBe(true);
		expect(at('lose-an-app', done)).toBe('complete');
	});

	it('walks the sale from the load test to the survivors', () => {
		const board = starterInstallation(chapter, 'survivor-capacity');
		expect(tool(board, 'db')[0].level).toBe(2);
		expect(at('survivor-capacity', { board, looked: true, passed: false, metrics: {} })).toBe('rehearse');
		// A board carried over from maintenance night still has PostgreSQL at 1×.
		const carried = structuredClone(board);
		tool(carried, 'db')[0].level = 1;
		expect(at('survivor-capacity', { board: carried, looked: true, passed: false, metrics: {} })).toBe('scale-database');
		expect(coachTitle('survivor-capacity', rehearse('survivor-capacity', carried))).toBe('Not quite: PostgreSQL ran out of capacity');

		const second = rehearse('survivor-capacity', board);
		expect(second.passed).toBe(false);
		expect(at('survivor-capacity', second)).toBe('survivors');
		expect(coachTitle('survivor-capacity', second)).toBe('Not quite: the survivor gets everything');

		tool(board, 'app')[0].level = 2;
		const lopsided = rehearse('survivor-capacity', board);
		expect(lopsided.passed).toBe(false);
		expect(at('survivor-capacity', lopsided)).toBe('survivors');
		expect(guidedScripts['survivor-capacity'].coach!(lopsided)?.[0].paragraphs[0]).toMatch(/One Node.js is at 2×/);

		tool(board, 'app')[1].level = 2;
		const both = rehearse('survivor-capacity', board);
		expect(both).toMatchObject({ passed: true, metrics: { 'Installed lease ($/hr)': 60 } });
		expect(at('survivor-capacity', both)).toBe('complete');
	});

	it('accepts a third app and coaches an over-budget pass', () => {
		const board = starterInstallation(chapter, 'survivor-capacity');
		tool(board, 'db')[0].level = 2;
		const third = install(board, 'app', 600, 370);
		attach(board, tool(board, 'gateway')[0], third);
		attach(board, third, tool(board, 'db')[0]);
		const run = rehearse('survivor-capacity', board);
		expect(run).toMatchObject({ passed: true, metrics: { 'Installed lease ($/hr)': 52 } });
		expect(at('survivor-capacity', run)).toBe('complete');
		tool(board, 'db')[0].level = 3;
		for (const app of tool(board, 'app')) app.level = 2;
		expect(coachTitle('survivor-capacity', rehearse('survivor-capacity', board))).toBe('Not quite: over budget');
	});
});

describe('on call guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'on-call')!;
	function rehearse(id: string, board: Installation, inspected: string[] = []): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics, measured: structuredClone(board), inspected };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};
	const coachTitle = (id: string, context: GuideContext) => guidedScripts[id].coach!(context)?.[0].title;
	const pool = (board: Installation) => board.nodes.find(node => node.tool === 'pool')!;
	const db = (board: Installation) => board.nodes.find(node => node.tool === 'db')!;
	const setup = (id: string, connections: string, level: number) => {
		const board = starterInstallation(chapter, id);
		pool(board).settings.connections = connections;
		db(board).level = level;
		return board;
	};

	it('keeps a separate starter board for each goal', () => {
		expect(chapter.separateBoards).toBe(true);
		expect(starterInstallation(chapter, 'oncall-alert').nodes.filter(node => node.tool === 'app')).toHaveLength(2);
		expect(starterInstallation(chapter, 'oncall-sale').nodes.filter(node => node.tool === 'app')).toHaveLength(3);
	});

	it('walks the 7 a.m. alert from evidence to the halving test to a sized pool', () => {
		const board = starterInstallation(chapter, 'oncall-alert');
		expect(pool(board).settings.connections).toBe('40');
		expect(at('oncall-alert', { board, looked: true, passed: false, metrics: {} })).toBe('rehearse');
		const first = rehearse('oncall-alert', board);
		expect(first.passed).toBe(false);
		// Too many connections: slow queries on busy cores.
		expect(first.metrics['Database query speed at peak (%)']).toBeLessThan(50);
		expect(first.metrics['Database cores busy at peak (%)']).toBe(100);
		expect(at('oncall-alert', first)).toBe('read');
		expect(at('oncall-alert', { ...first, inspected: [db(board).id] })).toBe('halve');
		pool(board).settings.connections = '20';
		const halved = rehearse('oncall-alert', board, [db(board).id]);
		expect(halved.metrics['Database query speed at peak (%)']).toBeGreaterThan(first.metrics['Database query speed at peak (%)']);
		expect(halved.metrics['Database answered at peak (/s)']).toBeGreaterThanOrEqual(first.metrics['Database answered at peak (/s)']);
		expect(at('oncall-alert', halved)).toBe('size');
		expect(coachTitle('oncall-alert', halved)).toBe('Not quite: still too many connections');
		pool(board).settings.connections = '10';
		const done = rehearse('oncall-alert', board, [db(board).id]);
		expect(done.passed).toBe(true);
		expect(at('oncall-alert', done)).toBe('complete');
	});

	it('coaches each wrong turn on the 7 a.m. alert', () => {
		expect(coachTitle('oncall-alert', rehearse('oncall-alert', setup('oncall-alert', '3', 2)))).toBe('Not quite: idle cores');
		expect(rehearse('oncall-alert', setup('oncall-alert', '40', 3)).passed).toBe(false);
		expect(coachTitle('oncall-alert', rehearse('oncall-alert', setup('oncall-alert', '40', 3)))).toBe('Not quite: over budget');
		expect(rehearse('oncall-alert', setup('oncall-alert', '4', 2)).passed).toBe(true);
	});

	it('needs both fixes for the Saturday sale, and coaches each half', () => {
		const start = rehearse('oncall-sale', setup('oncall-sale', '40', 2));
		expect(at('oncall-sale', start)).toBe('read');
		expect(coachTitle('oncall-sale', start)).toBe('Not quite: connections are in each other’s way');
		// Connections fixed, capacity still short: full speed, every core busy, fewer answered than asked.
		const sized = rehearse('oncall-sale', setup('oncall-sale', '10', 2));
		expect(sized.passed).toBe(false);
		expect(sized.metrics['Database query speed at peak (%)']).toBe(100);
		expect(sized.metrics['Database answered at peak (/s)']).toBeLessThan(sized.metrics['Database asked at peak (/s)']);
		expect(coachTitle('oncall-sale', sized)).toBe('Not quite: every core is busy at full speed');
		expect(coachTitle('oncall-sale', rehearse('oncall-sale', setup('oncall-sale', '40', 3)))).toBe('Not quite: connections are in each other’s way');
		expect(coachTitle('oncall-sale', rehearse('oncall-sale', setup('oncall-sale', '5', 3)))).toBe('Not quite: idle cores');
		expect(coachTitle('oncall-sale', rehearse('oncall-sale', setup('oncall-sale', '15', 4)))).toBe('Not quite: over budget');
		const fixed = rehearse('oncall-sale', setup('oncall-sale', '10', 3), [db(setup('oncall-sale', '10', 3)).id]);
		expect(fixed).toMatchObject({ passed: true, metrics: { 'Installed lease ($/hr)': 67 } });
		expect(at('oncall-sale', fixed)).toBe('complete');
	});
});

describe('request path guided scripts', () => {
	const chapter = chapters.find(c => c.id === 'request-path')!;
	const keys = {
		bandwidth: recipeControl('network-bandwidth', 'bandwidth'), buffer: recipeControl('send-buffer', 'buffer'),
		depth: recipeControl('server-queue', 'depth'), threads: recipeControl('cpu-contention', 'threads'),
	};
	const fiber = (board: Installation) => board.nodes.find(node => node.tool === 'fiber')!;
	const app = (board: Installation) => board.nodes.find(node => node.tool === 'app')!;
	function set(board: Installation, bandwidth: number, buffer: number, depth: number, threads: number) {
		fiber(board).settings[keys.bandwidth] = String(bandwidth);
		fiber(board).settings[keys.buffer] = String(buffer);
		app(board).settings[keys.depth] = String(depth);
		app(board).settings[keys.threads] = String(threads);
		return board;
	}
	function rehearse(id: string, board: Installation): GuideContext {
		const result = measure(installedMission(id, board), {}, 7143);
		return { board, looked: true, passed: result.passed, metrics: result.metrics, measured: structuredClone(board) };
	}
	const at = (id: string, context: GuideContext) => {
		const s = guidedScripts[id];
		return s.objectives[currentObjectiveIndex(s, context)]?.id ?? 'complete';
	};
	const coachTitle = (id: string, context: GuideContext) => guidedScripts[id].coach!(context)?.[0].title;

	it('walks the clear night from a slow uplink to worker threads', () => {
		const id = 'network-bandwidth';
		const board = starterInstallation(chapter, id);
		expect(at(id, { board, looked: false, passed: false, metrics: {} })).toBe('look');
		const first = rehearse(id, board);
		expect(first.passed).toBe(false);
		expect(first.metrics['Rejected at adapter']).toBeGreaterThan(0);
		expect(at(id, first)).toBe('uplink');
		expect(coachTitle(id, first)).toBe('Not quite: dropped at the send buffer');
		fiber(board).settings[keys.bandwidth] = '128';
		const fast = rehearse(id, board);
		expect(fast.metrics['Rejected at adapter']).toBe(0);
		expect(fast.metrics['Finished after deadline']).toBeGreaterThan(0);
		expect(at(id, fast)).toBe('threads');
		expect(coachTitle(id, fast)).toBe('Not quite: late at Node.js');
		app(board).settings[keys.threads] = '16';
		const done = rehearse(id, board);
		expect(done.passed).toBe(true);
		expect(at(id, done)).toBe('complete');
	});

	it('records every exposure for the floor and draws each limit as slots', () => {
		const board = set(starterInstallation(chapter, 'server-queue'), 128, 4, 16, 16);
		const run = installedMission('server-queue', board).start({}, 7143);
		run.step();
		const floor = run.floor?.();
		const fiberId = fiber(board).id, appId = app(board).id;
		expect(floor?.slots?.(fiberId)).toEqual([{ label: 'Send buffer', capacity: 4, serviceSlots: 1 }]);
		expect(floor?.slots?.(appId)).toEqual([{ label: 'Queue slots', capacity: 16, serviceSlots: 16 }]);
		const stays = floor?.traffic?.stays ?? [];
		// Four fit in the buffer; the other twelve of the burst are dropped at the uplink.
		expect(stays.filter(stay => stay.node === fiberId && stay.rejected)).toHaveLength(12);
		expect(floor?.traffic?.legs.filter(leg => !leg.reply).map(leg => leg.t1 - leg.t0)).toEqual([62.5, 62.5, 62.5, 62.5]);
	});

	it('coaches each wrong turn on the firmware burst', () => {
		const id = 'server-queue';
		const fresh = () => starterInstallation(chapter, id);
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 4, 16, 16)))).toBe('Not quite: the burst still overflows');
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 8, 16, 16)))).toBe('Not quite: the burst still overflows');
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 16, 8, 16)))).toBe('Not quite: refused at Node.js');
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 16, 16, 8)))).toBe('Not quite: late at Node.js');
		const done = rehearse(id, set(fresh(), 128, 16, 16, 16));
		expect(done.passed).toBe(true);
		expect(at(id, done)).toBe('complete');
	});

	it('passes the budget cut only by trading speed for the extra second', () => {
		const id = 'packet-budget';
		const fresh = () => starterInstallation(chapter, id);
		const start = rehearse(id, set(fresh(), 128, 16, 16, 16));
		expect(start.metrics['Lease credits']).toBe(20);
		expect(coachTitle(id, start)).toBe('Not quite: over budget');
		expect(at(id, start)).toBe('trim');
		expect(coachTitle(id, rehearse(id, set(fresh(), 32, 16, 16, 16)))).toBe('Not quite: too slow');
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 8, 16, 8)))).toBe('Not quite: dropped at the send buffer');
		expect(coachTitle(id, rehearse(id, set(fresh(), 128, 16, 8, 8)))).toBe('Not quite: refused at Node.js');
		for (const [bandwidth, depth, threads, credits] of [[128, 16, 8, 16], [64, 16, 8, 14], [64, 8, 8, 12]]) {
			const run = rehearse(id, set(fresh(), bandwidth, 16, depth, threads));
			expect(run.passed).toBe(true);
			expect(run.metrics['Lease credits']).toBe(credits);
		}
	});
});
