// Junior: the order desk has become a parts store, and one of everything no longer holds. Each level asks for one
// design idea at scale: spare capacity for the machine that fails, a cache for the hot product, replicas for a
// catalog too wide to cache, and then all three on a budget.
import type { BuildingRecord, CableRecord, FloorRecord } from '../../game/placeables/defs';
import type { RequestClass } from '../../factory/workload';
import type { LiveEvent } from '../../game/live/timeline';
import type { BuildingType } from '../../game/placeables/catalog';
import type { LiveChapter } from './level';

const building = (id: string, type: string, u: number, v: number, level?: number): BuildingRecord =>
	({ id, type, at: { u, v }, ...(level ? { settings: { level } } : {}) });
const cable = (id: string, from: string, to: string): CableRecord => ({ id, type: 'cable', from, to });

/** Product pages: most crews open a handful of parts. */
const pages = (perSecond: number, hot = 0.3, keys = 50): RequestClass =>
	({ id: 'pages', label: 'Product pages', op: 'page', perSecond, sizeMB: 0.1, hot, keys, promiseMs: 200 });
/** Catalog browsing: thousands of parts, each opened rarely. */
const browse = (perSecond: number): RequestClass =>
	({ id: 'browse', label: 'Catalog browsing', op: 'page', perSecond, sizeMB: 0.1, hot: 0.02, keys: 5000, promiseMs: 200 });

const appIds = ['nodejs', 'nodejs-2', 'nodejs-3', 'nodejs-4', 'nodejs-5', 'nodejs-6'];
/** The dock, NGINX and `n` server platforms behind it, each cabled to every id in `to`. */
function store(n: number, back: readonly BuildingRecord[], to: readonly string[], extra: readonly CableRecord[] = []): FloorRecord {
	const apps = appIds.slice(0, n).map((id, i) => building(id, 'nodejs', 11, -3 * (n - 1) + 6 * i));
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
const data: BuildingType[] = [...web, 'redis', 'pgbouncer', 'postgresql-replica'];
/** A new replica copies the database for a moment before it answers. */
const copies = { settleMs: 50, warmupMs: 300 };

export const junior: LiveChapter = {
	id: 'parts-store', rank: 'Junior', title: 'The Parts Store',
	premise: 'The order desk became a store for every rocket part. One of each machine no longer holds: design for failure, for one hot product and for a catalog too wide to cache.',
	levels: [
		{
			id: 'survivor-capacity', title: 'Survivor capacity',
			brief: 'Two server platforms answer 150 product pages a second between them, and a rolling deploy restarts every platform in turn. One platform alone answers about 95 a second, so a restart leaves the survivor buried. Keep enough capacity that losing any one platform still covers the load.',
			hints: ['Count it out: with one platform down, can the rest answer 150 a second?', 'Add a platform behind NGINX and cable it to PostgreSQL, or make each platform bigger.',
				'The deploy restarts the platforms you add too, one at a time.'],
			start: store(2, [building('postgresql', 'postgresql', 18, 0, 4)], ['postgresql']),
			palette: web,
			workload: [pages(150)],
			timeline: {
				loopMs: 2400,
				events: ['nodejs', 'nodejs-2', 'nodejs-3', 'nodejs-4'].map((target, i) =>
					({ at: 300 + 600 * i, event: { kind: 'outage', target, forMs: 450, label: 'Rolling deploy restarts a platform' } as LiveEvent })),
			},
			meters: { windowMs: 1000 },
			goals: [{ meter: 'uptime', atLeast: 92 }],
			holdMs: 3000,
		},
		{
			id: 'viral-product', title: 'The viral product',
			brief: 'Every few seconds one part goes viral: traffic jumps two and a half times and nine in ten pages ask for the same product. PostgreSQL tops out at tier 4, about 240 queries a second, and the rush asks for 300. A cache answers a repeated question without asking the database.',
			hints: ['Place Redis and cable every platform to it. The platforms check Redis first and ask PostgreSQL only on a miss.',
				'Three platforms answer about 285 pages a second. The rush needs a fourth.'],
			start: store(3, [building('postgresql', 'postgresql', 18, 0, 4)], ['postgresql']),
			palette: [...web, 'redis'],
			workload: [pages(120, 0.2, 200)],
			timeline: {
				loopMs: 2500,
				events: [
					{ at: 800, event: { kind: 'burst', factor: 2.5, forMs: 800, label: 'A part goes viral' } },
					{ at: 800, event: { kind: 'hotKey', cls: 'pages', share: 0.9, forMs: 800 } },
				],
			},
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'p95', atMost: 150 }],
			holdMs: 3500,
		},
		{
			id: 'wide-catalog', title: 'The wide catalog',
			brief: 'Crews now browse the whole catalog: 280 pages a second, spread over five thousand parts. Redis rarely holds the part someone asks for, and PostgreSQL at tier 4 answers about 240. Read replicas each keep a copy of the database. Behind PgBouncer, reads go to the replicas and PostgreSQL keeps the writes.',
			hints: ['Place a PostgreSQL replica. Cable PostgreSQL to it (the copy), and PgBouncer to it (the reads).',
				'A replica answers about 60 reads a second per tier, and copies for a moment before it starts.',
				'Redis costs rent and barely helps here.'],
			start: store(4, [
				building('redis', 'redis', 16, -9),
				building('pgbouncer', 'pgbouncer', 16, 0),
				building('postgresql', 'postgresql', 22, -6, 4),
			], ['redis', 'pgbouncer'], [cable('', 'pgbouncer', 'postgresql')]),
			palette: data,
			workload: [browse(280)],
			timeline: { events: [] },
			copies,
			goals: [{ meter: 'uptime', atLeast: 95 }, { meter: 'p95', atMost: 150 }],
			holdMs: 3000,
		},
		{
			id: 'scale-on-budget', title: 'Scale on a budget',
			brief: 'Featured parts and catalog browsing arrive together, platforms restart at random, and the store has to pay for itself. Each answered page earns $0.15 and every machine charges rent by the second. The store today is one huge database that cannot keep up. Spend on the machine that fits each kind of traffic.',
			hints: ['Featured pages repeat a few parts: what answers repeats cheaply?', 'Browsing is wide: what spreads reads?',
				'Keep a spare platform for restarts, and lower tiers you no longer need.'],
			start: store(2, [building('pgbouncer', 'pgbouncer', 16, 0), building('postgresql', 'postgresql', 22, 0, 4)],
				['pgbouncer'], [cable('', 'pgbouncer', 'postgresql')]),
			palette: data,
			workload: [pages(110, 0.8, 20), browse(110)],
			timeline: { events: [], random: restarts(400, 1500) },
			economy: { startCash: 80, pricePerReply: 0.15, rentScale: 0.36, buildScale: 1 },
			meters: { windowMs: 1000 },
			copies,
			goals: [{ meter: 'uptime', atLeast: 90 }, { meter: 'profitRate', atLeast: 0 }],
			holdMs: 4000,
		},
	],
};
