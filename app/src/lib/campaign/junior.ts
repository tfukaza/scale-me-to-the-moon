// Junior: the order desk has become a parts store, and one of everything no longer holds. Each level asks for one
// design idea at scale: spare capacity for the machine that fails, a cache for the hot product, read-only copies kept
// by a trigger for a catalog too wide to cache, and then all three on a budget.
import type { BuildingRecord, CableRecord, FloorRecord } from '../game/placeables/defs';
import type { RequestClass } from '../game/service/workload';
import type { LiveEvent } from '../game/live/timeline';
import type { BuildingType } from '../game/placeables/catalog';
import type { LiveChapter, LiveLevel } from './level';
import { valueColumns } from '../game/resources/statement';
import { building, endpointPlatform, loadPort, savePort, servingLayout } from '../game/placeables/layouts';

const cable = (id: string, from: string, to: string): CableRecord => ({ id, type: 'cable', from, to });

/** Product pages: most crews open a handful of parts. */
const pages = (perSecond: number, hot = 0.3, keys = 50): RequestClass =>
	({ id: 'pages', label: 'Product pages', op: 'page', perSecond, sizeMB: 0.1, hot, keys, promiseMs: 200 });
/** The parts catalog: every part, its stock and its price. Anyone may read or restock any part. */
const catalog: Pick<LiveLevel, 'tables' | 'users'> = {
	tables: [{ name: 'parts', key: 'id', rows: 256, columns: [valueColumns.stock, valueColumns.price] }],
	users: { count: 128, slots: 2 },
};
const viewPart = 'GET /parts/:id', restockPart = 'PUT /parts/:id';
/** Catalog browsing: every part in the catalog, each opened rarely. `hot` is the share that asks for the featured part. */
const browse = (perSecond: number, hot = 0.02, id = 'browse', label = 'Catalog browsing'): RequestClass =>
	({ id, label, op: 'page', endpoint: viewPart, table: 'parts', perSecond, sizeMB: 0.1, hot, keys: 256, promiseMs: 200 });
/** Suppliers restocking parts: each save changes a part's stock and price. */
const restock = (perSecond: number): RequestClass =>
	({ id: 'restock', label: 'Suppliers restocking', op: 'page', write: true, endpoint: restockPart, table: 'parts', perSecond, sizeMB: 0.1, hot: 0, keys: 256, promiseMs: 200 });
/** The dock, NGINX and `n` two-endpoint platforms behind it, both Calls of each cabled to every id in `to`. */
function catalogStore(n: number, back: readonly BuildingRecord[], to: readonly string[], extra: readonly CableRecord[] = []): FloorRecord {
	const apps = appIds.slice(0, n).map((id, i) => endpointPlatform(id, 11, -5 * (n - 1) + 10 * i, restockPart, 'parts'));
	let k = 0;
	const next = () => 'cable-' + ++k;
	return {
		buildings: [building('modem', 'modem', 0, 0), building('nginx', 'nginx', 5, 0), ...apps, ...back],
		cables: [
			cable(next(), 'modem', 'nginx'),
			...apps.map(a => cable(next(), 'nginx', a.id)),
			...apps.flatMap(a => to.flatMap(t => [{ ...cable(next(), a.id, t), ports: { from: savePort(a.id) } }, { ...cable(next(), a.id, t), ports: { from: loadPort(a.id) } }])),
			...extra.map(c => ({ ...c, id: next() })),
		],
	};
}

const appIds = ['nodejs', 'nodejs-2', 'nodejs-3', 'nodejs-4', 'nodejs-5', 'nodejs-6'];
/** The dock, NGINX and `n` server platforms behind it, each cabled to every id in `to`. */
function store(n: number, back: readonly BuildingRecord[], to: readonly string[], extra: readonly CableRecord[] = [], cols?: number): FloorRecord {
	const apps = appIds.slice(0, n).map((id, i) => {
		const record = building(id, 'nodejs', 11, -3 * (n - 1) + 6 * i);
		// A wider platform leaves room beside the serving modules to fit more.
		return cols ? { ...record, size: { tiles: cols, depth: 4 }, modules: servingLayout(id, cols, 4) } : record;
	});
	let k = 0;
	const next = () => 'cable-' + ++k;
	return {
		buildings: [building('modem', 'modem', 0, 0), building('nginx', 'nginx', 5, 0), ...apps, ...back],
		cables: [
			cable(next(), 'modem', 'nginx'),
			...apps.map(a => cable(next(), 'nginx', a.id)),
			...apps.flatMap(a => to.map(t => cable(next(), a.id, t))),
			...extra.map(c => ({ ...c, id: next() })),
		],
	};
}

/** Any of the first `n` platforms, the ones the player adds included, may restart at random. */
const restarts = (forMs: number, meanGapMs: number, n = 4) => ({
	meanGapMs,
	table: appIds.slice(0, n).map(target => ({ weight: 1, event: { kind: 'outage', target, forMs, label: 'Server platform restarts' } as LiveEvent })),
});

const web: BuildingType[] = ['nodejs', 'nginx', 'postgresql'];
const data: BuildingType[] = [...web, 'redis', 'pgbouncer', 'pgpool', 'trigger'];

export const junior: LiveChapter = {
	id: 'parts-store', rank: 'Junior', title: 'The Parts Store',
	premise: 'The order desk became a store for every rocket part. One of each machine no longer holds: design for failure, for one hot product and for a catalog too wide to cache.',
	levels: [
		{
			id: 'survivor-capacity', title: 'Survivor capacity',
			brief: 'Two server platforms answer 150 product pages a second between them, and a rolling deploy restarts every platform in turn. One platform alone answers about 100 a second, so a restart leaves the survivor buried. Keep enough capacity that losing any one platform still covers the load.',
			hints: ['Count it out: with one platform down, can the rest answer 150 a second?', 'Add a platform behind NGINX and cable it to PostgreSQL, or make each platform bigger.',
				'The deploy restarts the platforms you add too, one at a time.'],
			start: store(2, [building('postgresql', 'postgresql', 18, 0, 4)], ['postgresql']),
			palette: web,
			workload: [pages(150)],
			timeline: {
				loopMs: 4000,
				events: ['nodejs', 'nodejs-2', 'nodejs-3', 'nodejs-4'].map((target, i) =>
					({ at: 300 + 1000 * i, event: { kind: 'outage', target, forMs: 450, label: 'Rolling deploy restarts a platform' } as LiveEvent })),
			},
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 92 }],
			holdMs: 3000,
		},
		{
			id: 'viral-product', title: 'The viral product',
			brief: 'Every few seconds one part goes viral: traffic jumps two and a half times and nine in ten pages ask for the same product. PostgreSQL tops out at performance 4, about 240 queries a second, and the rush asks for 300. A cache answers a repeated question without asking the database.',
			hints: ['Redis answers only what a Query asks it. Fit a Query that asks Redis first; its failed lift carries a miss on to a Router set to send misses aside, then to a Query on PostgreSQL and a Query that keeps the row in Redis, before a Reply.',
				'A miss walks three Queries and is slower than asking PostgreSQL alone, so most pages must hit: give Redis room for every product in its settings.',
				'A platform passes about 100 pages a second through a Query, whichever store it asks. Watch the platforms in the rush and add one if they fill.'],
			start: store(3, [building('postgresql', 'postgresql', 22, 0, 4)], ['postgresql'], [], 7),
			palette: [...web, 'redis'],
			workload: [pages(120, 0.2, 200)],
			timeline: {
				loopMs: 2500,
				events: [
					{ at: 800, event: { kind: 'burst', factor: 2.5, forMs: 800, label: 'A part goes viral' } },
					{ at: 800, event: { kind: 'hotKey', cls: 'pages', share: 0.9, forMs: 800 } },
				],
			},
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'p95', atMost: 180 }],
			holdMs: 3500,
		},
		{
			id: 'wide-catalog', title: 'The wide catalog',
			brief: 'Crews now browse the whole catalog, 300 pages a second spread over every part, while suppliers restock parts (PUT /parts/:id). PostgreSQL at performance 4 answers about 240 queries a second. A second PostgreSQL set read-only can answer reads too, but it starts with the catalog as it was: only a Trigger cabled from PostgreSQL copies each restock to it. A crew that sees old stock after a restock counts the page as wrong.',
			hints: ['Place a PostgreSQL and set it read-only. Cable PgBouncer to it: PgBouncer then sends reads to both databases in turn, and saves only to the one that takes them.',
				'Place a Trigger. Cable PostgreSQL to the Trigger (its row changes) and the Trigger to the copy (the UPSERTs).',
				'PgBouncer splits reads evenly over the databases behind it, and each performance level answers about 60 queries a second.'],
			start: catalogStore(6, [
				building('pgbouncer', 'pgbouncer', 19, 0),
				building('postgresql', 'postgresql', 25, -6, 4),
			], ['pgbouncer'], [cable('', 'pgbouncer', 'postgresql')]),
			palette: data,
			workload: [browse(300), restock(12)],
			...catalog,
			timeline: { events: [] },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'p95', atMost: 150 }],
			holdMs: 3000,
		},
		{
			id: 'scale-on-budget', title: 'Scale on a budget',
			brief: 'Featured parts and catalog browsing arrive together, platforms restart at random, and the store has to pay for itself. Each answered page earns $0.15 and every machine charges rent by the second. The store today is two platforms and one huge database: it cannot keep up, and paying for more of the same leaves nothing over. Spend on the machine that fits each kind of traffic.',
			hints: ['Featured pages repeat one part: what answers repeats cheaply?', 'Browsing is wide: what spreads reads? Nobody restocks here, so a copy needs no trigger.',
				'Keep a spare platform for restarts, and lower performance levels you no longer need.'],
			start: catalogStore(2, [building('pgbouncer', 'pgbouncer', 19, 0), building('postgresql', 'postgresql', 25, 0, 4)],
				['pgbouncer'], [cable('', 'pgbouncer', 'postgresql')]),
			palette: data,
			workload: [browse(110, 0.8, 'featured', 'Featured parts'), browse(110)],
			...catalog,
			timeline: { events: [], random: restarts(400, 1500) },
			economy: { startCash: 80, pricePerReply: 0.15, rentScale: 0.35, buildScale: 1 },
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 90 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 4000,
		},
	],
};
