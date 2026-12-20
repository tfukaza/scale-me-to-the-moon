import { messageHopMs } from '../../game/traffic';
import type { Mark } from './types';
import { packPage } from '../../game/resources/packing-slip';
import { inspectOrder, inspectPage, piece, requestSlip, type Piece } from '../../game/resources/order';
import { FeedService, type FeedPage, type PendingTransfer } from '../../factory/feed-service';
import type { ReaderSpan } from '../../game/packet-mark';
import { editions } from '../../construction/profiles';
import { bench, fit, type Feed, type Goal, type LineCard, type StationPlan, type Tape } from './line-core';

const desks = bench(
	['client', 'Readers'],
	['app', 'Server platform', 'nodejs'],
	['queue', 'RabbitMQ', 'rabbitmq'],
	['worker', 'Server platform worker', 'nodejs'],
	['store', 'PostgreSQL', 'postgresql'],
);
const readList = fit(
	1,
	'list',
	'Read list',
	'Include saved story IDs for this reader. Merge by ID, newest first.',
	['Skip list', false],
	['Use list', true],
);
const local = [
	fit(
		2,
		'expandThrough',
		'On publish',
		'Sending copies costs one insert per follower. Originals always stay in PostgreSQL.',
		['Save only', 0],
		['Fan out', Infinity],
	),
	readList,
	fit(
		1,
		'readAbove',
		'Read authors',
		'Look up every followed author directly, or skip these reads.',
		['All authors', 0],
		['No authors', Infinity],
	),
];
const mixed = [
	fit(
		2,
		'expandThrough',
		'Send copies',
		'Each author below or equal to the limit sends one ID per follower. Each insert takes 20 ms.',
		['Off', 0],
		['≤ 8', 8],
		['≤ 16', 16],
		['≤ 32', 32],
		['All', Infinity],
	),
	readList,
	fit(
		1,
		'readAbove',
		'Read authors',
		'Fetch stories directly from followed authors above this follower count. Each lookup costs 10 ms.',
		['All authors', 0],
		['> 8', 8],
		['> 16', 16],
		['> 32', 32],
		['No authors', Infinity],
	),
	fit(
		4,
		'cache',
		'Author copy',
		'Redis holds shared author IDs for 8 s. Purging drops a copy when its author publishes.',
		['Off', 'none'],
		['8 s', 'ttl'],
		['Purge', 'invalidate'],
	),
];

function edition(
	index: number,
	title: string,
	goal: number,
	id: string,
	start: number[],
	lesson: string,
	budget: Goal[],
	cache = false,
): LineCard {
	const data = editions[index];
	const load: Feed = {
		mode: 'projection',
		duration: data.duration,
		load: {
			audiences: data.links.map((followers) => followers.length),
			writers: data.records.map((post) => post.row.group),
			burst: data.visits.filter((v) => v.at === data.visits[0].at).length,
			refreshAfter: data.visits.some((v) => v.at === data.visits[0].at + 900) ? 900 : undefined,
		},
	};
	return {
		id,
		goal,
		title,
		start,
		lesson,
		load,
		brief: data.brief + ' Serve 95% current within 200 ms.',
		pads: cache
			? bench(
					['client', 'Readers'],
					['app', 'Server platform', 'nodejs'],
					['queue', 'RabbitMQ', 'rabbitmq'],
					['worker', 'Server platform worker', 'nodejs'],
					['store', 'SQL + Redis'],
				)
			: desks,
		sockets: cache ? mixed : local,
		goals: [
			['onTime', 'Current in 200 ms', 95, false, '%'],
			...budget,
			['pending', 'Pending copies', 0, true],
		],
	};
}
const quiet: Goal = ['writes', 'List writes', 10, true];
const speed: Goal = ['longest', 'Slowest copy', 500, true, 'ms'];
export const readingList = [
	edition(
		0,
		'Quiet desks',
		1,
		'reading-list',
		[1, 1, 1],
		'One visit can afford eight author lookups. Preparing 16 lists per story pays even for readers who never visit.',
		[quiet],
	),
	edition(
		1,
		'Morning rush',
		2,
		'reading-list',
		[0, 0, 0],
		'Prepared lists shift work to publication. One lookup per visitor shortens the read queue, provided copies arrive before breakfast.',
		[speed],
	),
];
export const celebrity = [
	edition(
		2,
		'A guest from orbit',
		1,
		'celebrity',
		[4, 1, 4, 0],
		'One visitor can fetch both authors directly. Sending hundreds of copies instead keeps a local column waiting behind the dispatch from orbit.',
		[quiet],
		true,
	),
	edition(
		3,
		'Landing day',
		2,
		'celebrity',
		[0, 0, 0, 0],
		'The short lists fit the copy budget. Reading the large author directly avoids hundreds of inserts. Every author must still be covered on read.',
		[['writes', 'List writes', 40, true], speed],
		true,
	),
];

// Keep the installed parts and goals. Only the traffic and audience change.
const landing = celebrity[1];
if (landing.load.mode !== 'projection') throw new Error('Expected a publication batch');
export const growth: LineCard = {
	...landing,
	title: 'A desk doubles',
	brief:
		'Extra shift · One local desk grew from 16 to 32 followers. Seven readers return twice per wave. Keep 95% current within 200 ms, at most 40 writes and no copy over 500 ms.',
	start: [2, 1, 2, 0],
	lesson:
		'Fetching two authors increased read work. A shared copy saved lookups on repeat visits, but the next publication had to retire that copy.',
	load: {
		...landing.load,
		load: {
			...landing.load.load,
			burst: 7,
			audiences: landing.load.load.audiences.map((n, i) => (i === 1 ? 32 : n)),
		},
	},
};

const deadline = 200;

/** Inspect the same slot snapshot that served this visit. A revision is a
 * publication ID, shared by all the boxes that received that master. */
function packageRead(page: FeedPage, entry: Mark, stock: readonly string[], cloned: boolean) {
	const crew = Number(page.packet.key) + 1;
	const wanted: Piece[] = [];
	const actual: Piece[] = [];
	const stored: Piece[] = [];
	const pulls: string[] = [];
	for (const source of page.sources) {
		const { author, ids, returned, pulled } = source;
		if (ids.length) wanted.push(piece(author, crew, ids[0]));
		if (source.stored !== undefined) stored.push(piece(author, crew, source.stored, 'secondary'));
		if (pulled) pulls.push(stock[author]);
		if (returned !== undefined) {
			const via = !pulled?.includes(returned) ? 'secondary' : page.hits.has(author) ? 'cache' : 'primary';
			actual.push(piece(author, crew, returned, via));
		}
	}
	entry.request = {
		...requestSlip(page.sent, 'Read', 'Package', crew + ' · complete kit'),
		recipient: 'Crew ' + crew,
	};
	entry.order = inspectOrder(wanted, actual).order;
	entry.input = {
		label: 'Saved box',
		text:
			'Crew ' +
			crew +
			' · ' +
			stored.length +
			'/' +
			wanted.length +
			' packed · ' +
			(cloned ? 'cloned' : 'skipped'),
		order: inspectOrder(stored, stored).order,
		empty: 'Empty box',
	};
	if (pulls.length > 0 && pulls.length <= 2) entry.text += ' · read ' + pulls.join(' + ');
}

function crewRequest(page: Pick<FeedPage, 'packet' | 'sent'>) {
	const recipient = 'Crew ' + (Number(page.packet.key) + 1);
	return { ...requestSlip(page.sent, 'Read', 'Receipt', recipient + ' · newest 10'), recipient };
}

function launchRead(page: FeedPage, entry: Mark, plan: StationPlan) {
	const crew = Number(page.packet.key) + 1;
	const saved = (page.box?.ids ?? []).map((id) => piece(5, id, 1, 'secondary'));
	const wanted = page.expected.map((id) => piece(5, id));
	const actual = page.received.map((id) => {
		const found = page.sources.find((source) => source.pulled?.includes(id));
		return piece(5, id, 1, !found ? 'secondary' : page.hits.has(found.author) ? 'cache' : 'primary');
	});
	entry.request = crewRequest(page);
	entry.contents = 'receipts';
	const inspection = inspectPage(wanted, actual, page.at - page.sent, deadline);
	Object.assign(entry, inspection);
	const examined = page.box?.examined ?? 0;
	const cloned = plan.list && !(page.chain?.full && page.chain.first === 'direct');
	const read = cloned ? examined + (examined === 1 ? ' row examined' : ' rows examined') : 'skipped';
	entry.input = {
		label: 'Crew box',
		text: 'Crew ' + crew + ' · ' + saved.length + ' saved · ' + read,
		order: inspectOrder(saved, saved).order,
		empty: 'Empty box',
	};
	if (cloned) entry.text += ' · ' + read;
	if (!inspection.slip.complete) entry.text += ' · ' + inspection.slip.matched + ' in place';
}

function handoff(page: FeedPage | PendingTransfer, tape: Tape, entry?: Mark) {
	const chain = page.chain;
	if (!chain) return;
	const fromBox = chain.first === 'list';
	const source = fromBox ? 'clone' : 'filter';
	const target = fromBox ? 'filter' : 'clone';
	const route = (fromBox ? 'Clone' : 'Filter') + ' → ' + (chain.full ? 'Reply' : fromBox ? 'Filter' : 'Clone');
	const note = route + ' · ' + (chain.full ? 'full tray' : chain.ids.length + ' on tray');
	// The full tray is still inspectable, but the first reader sends it
	// straight to Reply. Its neighbour never receives this order.
	if (entry) {
		entry.readVia = chain.full ? source : target;
		entry.text += ' · ' + route;
		if (chain.full && entry.slip?.complete) entry.text += ' · full tray';
	}
	const transfer = tape.record(chain.at, 1, 'work', Number(page.packet.key), note);
	if (!transfer) return;
	const pieces = chain.ids.map((id) =>
		piece(
			5,
			id,
			1,
			fromBox
				? 'secondary'
				: page.sources.some((s) => page.hits.has(s.author) && s.pulled?.includes(id))
					? 'cache'
					: 'primary',
		),
	);
	transfer.stage = 'Handoff';
	transfer.contents = 'receipts';
	transfer.order = inspectOrder(pieces, pieces).order;
	transfer.handoff = { source, by: entry?.at ?? tape.duration, full: chain.full };
	transfer.request = entry?.request ?? crewRequest(page);
	transfer.text = transfer.request.recipient + ' · ' + note;
	return transfer.request;
}

function readVia(filter: boolean, clone: boolean): Mark['readVia'] {
	return filter ? (clone ? 'both' : 'filter') : clone ? 'clone' : undefined;
}

function unpack(page: FeedPage, batch: Feed, plan: StationPlan, tape: Tape) {
	const reader = Number(page.packet.key);
	const stock = batch.stock;
	const elapsed = page.at - page.sent;
	const slip = packPage(
		page.expected,
		page.received,
		(id) => {
			const source = page.sources.find((s) => s.pulled?.includes(id));
			return !source ? 'secondary' : page.hits.has(source.author) ? 'cache' : 'primary';
		},
		elapsed,
		deadline,
	);
	const gap = slip.bays.find((b) => b.via === 'missing');
	let detail = '';
	let fault: Mark['routeFault'];
	if (gap) {
		const source = page.sources.find((s) => s.ids.includes(gap.id))!;
		const audience = batch.load.audiences[source.author];
		const prepared = batch.load.program
			? batch.load.program.distribute.includes(source.author)
			: audience <= plan.expandThrough;
		if (
			batch.load.order === 'revision' &&
			batch.load.program?.key === 'slot' &&
			source.ids.length > 1 &&
			source.ids[0] !== gap.id
		) {
			detail = 'Launch #' + gap.id + ' replaced by #' + source.ids[0] + ' in workshop ' + (source.author + 1);
		} else if (stock) {
			const reason = page.hits.has(source.author)
				? 'CDN has an old copy'
				: !prepared
					? 'No copy or master lookup'
					: !plan.list
						? 'Saved box skipped'
						: 'Update still in transit';
			detail =
				stock[source.author] + (source.returned !== undefined ? ' outdated' : ' missing') + ' · ' + reason;
		} else {
			let cause = 'Copy not ready at read';
			const direct = plan.readSizes?.includes(audience) ?? audience > plan.readAbove;
			// A full tray can also be correct. Only flag a bypass when the
			// skipped reader covered this workshop or held the missing receipt.
			if (page.chain?.full && (page.chain.first === 'list' ? direct : page.box?.ids.includes(gap.id))) {
				const tool = page.chain.first === 'list' ? 'filter' : 'clone';
				fault = { pad: 1, kind: 'skipped', source: tool };
				cause = 'Full tray skipped ' + (tool === 'filter' ? 'Filter' : 'Clone');
			} else if (page.hits.has(source.author)) {
				const empty = batch.orders ? 'an empty stack' : 'an empty list';
				cause = 'Redis still holds ' + (source.pulled?.map((n) => '#' + n).join(', ') || empty);
			} else if (!prepared) cause = batch.orders ? 'No copy or workshop lookup' : 'No copy or author lookup';
			else if (!plan.list) cause = batch.orders ? 'Saved stack skipped' : 'Prepared list skipped';
			const reach = batch.orders
				? 'workshop ' + (source.author + 1) + ' · ' + audience + ' crews'
				: audience + ' followers';
			detail = 'Missing #' + gap.id + ' · ' + reach + ' · ' + cause;
			// Diagnose a disconnected source only when it would have served
			// the missing ID. A slow copy or stale Redis entry is a different fault.
			if (!fault && batch.readers && source.pulled === undefined) {
				const tool = !plan.list && page.box?.ids.includes(gap.id) ? 'clone' : direct ? 'filter' : undefined;
				if (tool && !batch.readers[tool]?.connected) {
					const output = batch.readers[tool]?.output;
					const label = tool === 'clone' ? 'Clone' : 'Filter';
					fault = { pad: 1, kind: output === undefined ? 'missing' : 'unwired', output, source: tool };
					detail += ' · ' + (output === undefined ? 'No ' + label : label + ' disconnected');
				}
			}
		}
	} else if (!slip.complete) detail = 'Out of order';
	else {
		const count = (route: string) => slip.bays.filter((b) => b.via === route).length;
		detail = [
			['secondary', stock ? 'prepacked' : batch.orders ? 'from box' : 'list'],
			['primary', 'direct'],
			['cache', stock ? 'CDN' : 'Redis'],
		]
			.map(([k, label]) => (count(k) ? count(k) + ' ' + label : ''))
			.filter(Boolean)
			.join(' · ');
	}
	if (stock && slip.matched) {
		// The scanner shows one of this reply's actual clones. The case shows the whole result.
		const direct = slip.bays.flatMap((bay, i) => (bay.via === 'primary' || bay.via === 'cache' ? [i] : []));
		const part = direct.length
			? direct[reader % direct.length]
			: slip.bays.findIndex((b) => b.via !== 'missing');
		const src = slip.bays[part].via;
		const mark = tape.record(
			page.at - messageHopMs,
			1,
			'work',
			reader,
			src === 'secondary' ? 'Clone saved box' : 'Clone ' + stock[part],
			src === 'cache' ? 5 : 4,
		);
		if (mark) mark.component = part;
	}
	const entry = tape.record(
		page.at,
		0,
		'reply',
		reader,
		(stock || batch.orders ? 'Crew ' : 'Reader ') +
			(reader + 1) +
			' · ' +
			elapsed +
			' ms' +
			(slip.late ? ' total · ' + (elapsed - deadline) + ' ms late' : '') +
			' · ' +
			slip.matched +
			'/' +
			slip.bays.length +
			(batch.orders && !stock ? ' present' : '') +
			' · ' +
			detail,
		1,
	);
	if (entry) {
		entry.slip = slip;
		if (batch.orders) {
			if (stock) packageRead(page, entry, stock, plan.list);
			else {
				launchRead(page, entry, plan);
				if (page.probe) entry.readProbe = page.probe;
				if (batch.readers)
					entry.readVia = readVia(
						page.sources.some((s) => s.pulled !== undefined),
						plan.list,
					);
				if (batch.chainFault) {
					fault = { kind: 'unwired', pad: 1, output: batch.chainFault.output };
					entry.text = 'Crew ' + (reader + 1) + ' · ' + batch.chainFault.reason;
				}
				if (fault) entry.routeFault = fault;
				handoff(page, tape, entry);
			}
			return entry.request;
		}
		if (stock) {
			entry.stale = page.sources.flatMap((s) =>
				s.returned !== undefined && !s.ids.includes(s.returned) ? [s.author] : [],
			);
			const ids = page.sources.flatMap((s) => (s.stored === undefined ? [] : [s.stored]));
			const stored = packPage(page.expected, ids, () => 'secondary', 0, deadline);
			const stale = page.sources.flatMap((s) =>
				s.stored !== undefined && !s.ids.includes(s.stored) ? [s.author] : [],
			);
			entry.stored = {
				slip: stored,
				stale,
				text:
					'Crew ' +
					(reader + 1) +
					' · ' +
					stored.matched +
					'/' +
					stored.bays.length +
					' current before lookup' +
					(stale.length ? ' · ' + stale.length + ' old' : '') +
					(plan.list ? ' · Box cloned' : ' · Box skipped'),
			};
		}
	}
}

/** Observe the real service before its rolling traffic record expires. One slip per publication,
 * per example visit and per sampled worker handoff. The service still processes every subscriber. */
export function runFeed(batch: Feed, plan: StationPlan, seed: number, tape: Tape) {
	const stock = batch.stock;
	const jobs = new Map<number, number>();
	const launchOrders = batch.orders && !stock;
	const first = 200,
		spacing = 1800;
	const replies = new Set<number>();
	// The reply and DB service can land in different traffic windows.
	// Attribute one batched lookup by packet ID, never by crew or timestamp.
	const queries = new Map<number, { mark: Mark; wait: number }>();
	const origins = new Map<number, Pick<Mark, 'readVia' | 'request'>>();
	const overlapped = new Set<number>();
	// A reader can start another visit before its first result is back.
	// Carry the exact request through both DB legs, even across windows.
	function rememberQueries(queries: NonNullable<FeedPage['chain']>['queries'], request: Mark['request']) {
		for (const { id, source } of queries)
			origins.set(id, { readVia: source === 'list' ? 'clone' : 'filter', request });
	}
	const probes = new Map<number, Mark>();
	// An input may have two readers or return on a later traffic window.
	// Keep the original visit ID even when a branch uses a new SQL packet.
	const cpu = new Map<number, ReaderSpan[]>();
	const visits: { reader: number; visit: import('../../game/resources/client').ClientVisit }[] = [];
	const model = new FeedService(
		{ nodes: [], links: [], authorPrimary: false, replicaShare: 0 },
		{
			input: 'readers',
			app: 'api',
			db: 'db',
			queue: 'broker',
			worker: 'worker',
			cache:
				plan.cache === 'none'
					? undefined
					: { id: 'cache', ttl: 8000, invalidate: plan.cache === 'invalidate' },
		},
		{
			...batch.load,
			duration: batch.duration,
			first,
			spacing,
			visitsAfter: 600,
			deadline,
			pageSize: 10,
		},
		plan.expandThrough,
		{
			list: plan.list,
			above: plan.readAbove,
			first: batch.firstReader === 'filter' ? 'direct' : batch.firstReader === 'clone' ? 'list' : undefined,
			independent: batch.readers?.filter?.connected && batch.readers.clone?.connected,
		},
		seed,
		(page) => {
			replies.add(page.packet.id);
			const request = unpack(page, batch, plan, tape);
			if (page.chain) rememberQueries(page.chain.queries, request);
			else if (page.parallel) {
				rememberQueries(page.parallel.queries, request);
				for (const { id } of page.parallel.queries) if (id !== page.parallel.last) overlapped.add(id);
			} else if (batch.readers) {
				const direct = page.sources.some((s) => s.pulled !== undefined && !page.hits.has(s.author));
				origins.set(page.packet.id, { readVia: readVia(direct, plan.list), request });
			}
		},
		({ packet, source, phase, arrive, start, end }) => {
			const spans = cpu.get(packet.id) ?? [];
			spans.push({ source: source === 'list' ? 'clone' : 'filter', phase, arrive, start, end });
			cpu.set(packet.id, spans);
		},
		(reader, visit) => visits.push({ reader, visit }),
	);
	const traffic = model.floor().traffic;
	const requests = new Map<number, Mark>();
	const deliveries = new Map<number, number>();
	// Follow both ends of each sampled delivery, including the quiet readers.
	// An author ID can cover hundreds of copies, each with its own queue lifetime.
	const waiting = new Map<number, Mark>();
	const visibleReader = (key: number) => key < 16 || key % 16 === 15;
	const cacheWaves = new Set<number>();
	const cacheShelf = new Map<number, { key: number; version: number }>();
	let wave = 0;
	for (let ms = 1000; ms <= batch.duration; ms += 1000) {
		model.advanceTo(ms);
		for (const event of model.events()) {
			const at = Math.round(event.at * 1000);
			if (at === first + spacing * wave) {
				const author = batch.load.writers[wave++];
				const change = tape.record(
					at,
					4,
					'write',
					author,
					stock
						? stock[author] +
								' saved · ' +
								(plan.distribute.includes(author) ? batch.load.audiences[author] : 0) +
								' box updates'
						: event.label,
					1,
				);
				if (stock && change) change.component = author;
				if (launchOrders && change) {
					const id = batch.load.audiences.length + wave;
					const reach = batch.load.audiences[author];
					const copies = batch.load.program?.distribute.includes(author) ? reach : 0;
					change.text = 'Launch #' + id + ' · workshop ' + (author + 1) + ' · ' + copies + ' copies';
					change.request = requestSlip(at - 20, 'Create', 'Receipt', 'Workshop ' + (author + 1), [
						piece(5, id),
					]);
					change.order = change.request.order;
					change.stage = 'Ledger';
					change.contents = 'receipts';
				}
			}
		}
		for (const leg of traffic.legs) {
			if (leg.t0 < ms - 1000 || leg.t0 >= ms || leg.reply) continue;
			if (leg.kind === 'job' && visibleReader(Number(leg.key))) {
				const key = Number(leg.key);
				if (leg.to === 'broker') {
					const slot = batch.load.writers[(leg.t0 - first) / spacing];
					const mark = tape.record(
						leg.t1,
						2,
						'wait',
						key,
						(stock ? stock[slot] + ' → box ' : 'Queue insert for reader ') + (key + 1),
						1,
						batch.duration,
					);
					if (mark) {
						waiting.set(leg.id, mark);
						if (stock) {
							mark.component = slot;
							jobs.set(leg.id, slot);
						} else if (launchOrders) {
							const id = batch.load.audiences.length + (leg.t0 - first) / spacing + 1;
							jobs.set(leg.id, id);
							mark.text = 'Launch #' + id + ' → crew ' + (key + 1);
						}
					}
				}
				if (leg.from === 'broker') {
					const queued = waiting.get(leg.id);
					if (queued) queued.until = leg.t0;
					waiting.delete(leg.id);
					const pickup = tape.record(
						leg.t1,
						3,
						'work',
						key,
						(stock || launchOrders ? 'Pack box ' : 'Insert for reader ') + (key + 1),
						2,
						leg.t0 + model.insertMs,
					);
					if (pickup) {
						pickup.departed = leg.t0;
						if (stock) pickup.component = queued?.component;
					}
				}
			}
			if (leg.from === 'readers' && leg.kind === 'read') {
				const entry = tape.record(
					leg.t1,
					1,
					'read',
					Number(leg.key),
					stock
						? 'Crew ' + (Number(leg.key) + 1) + ' requests six parts'
						: batch.orders
							? 'Crew ' + (Number(leg.key) + 1) + ' requests newest 10 launches'
							: 'Reader ' + (Number(leg.key) + 1) + ' requests newest IDs',
					0,
				);
				if (entry) requests.set(leg.id, entry);
			}
			if (leg.to === 'cache' && !cacheWaves.has(stock ? leg.t0 * stock.length + Number(leg.key) : leg.t0)) {
				cacheWaves.add(stock ? leg.t0 * stock.length + Number(leg.key) : leg.t0);
				if (stock) {
					const slot = Number(leg.key);
					const purge = leg.kind === 'edit' && (leg.t0 - first) % spacing === 0;
					const op = leg.kind === 'read' ? 'read' : 'copy';
					const mark = tape.record(
						leg.t1,
						5,
						op,
						slot,
						(purge ? 'Purge ' : op === 'read' ? 'Check ' : 'Save ') + stock[slot],
						1,
					);
					if (mark) {
						mark.component = slot;
						if (purge) {
							cacheShelf.delete(slot);
							mark.purge = true;
						} else if (op === 'copy') {
							cacheShelf.delete(slot);
							cacheShelf.set(slot, { key: slot % 3, version: 1 });
						}
						mark.shelf = [...cacheShelf.values()].slice(-2);
					}
					continue;
				}
				const purge = launchOrders && leg.kind === 'edit' && (leg.t0 - first) % spacing === 0;
				const copy = tape.record(
					leg.t1,
					launchOrders ? 5 : 4,
					leg.kind === 'read' ? 'read' : 'copy',
					Number(leg.key),
					(launchOrders
						? (purge ? 'Purge' : leg.kind === 'read' ? 'Check' : 'Save') + ' workshop '
						: 'Redis · Author ') +
						(Number(leg.key) + 1),
					1,
				);
				if (copy && purge) copy.purge = true;
				if (batch.readers && copy?.op === 'read') probes.set(leg.id, copy);
			}
		}
		for (const stay of traffic.stays) {
			const probe = probes.get(stay.id);
			if (probe && stay.node === 'cache') {
				probe.readVia = 'filter';
				probe.until = stay.end;
				probes.delete(stay.id);
			}
			if (stay.node !== 'db' || stay.end < ms - 1000 || stay.end >= ms || !Number.isFinite(stay.end))
				continue;
			const key = Number(stay.key);
			if (stay.kind === 'job') {
				const count = (deliveries.get(key) ?? 0) + 1;
				deliveries.set(key, count);
				if (!visibleReader(key)) continue;
				const part = jobs.get(stay.id);
				const m = tape.record(
					stay.end,
					4,
					'copy',
					key,
					stock && part !== undefined
						? stock[part] + ' in box ' + (key + 1)
						: 'Reader ' + (key + 1) + ' · Copy ' + count,
					3,
				);
				if (m && stock) m.component = part;
				if (m && launchOrders && part !== undefined) {
					m.text = 'Crew ' + (key + 1) + ' · saved launch #' + part + ' · ' + model.insertMs + ' ms';
					m.request = requestSlip(stay.end - model.insertMs, 'Create', 'Receipt', 'Crew ' + (key + 1), [
						piece(5, part),
					]);
					m.order = m.request.order;
					m.stage = 'Ledger';
					m.contents = 'receipts';
				}
			}
			if (stay.kind === 'read') {
				const elapsed = stay.end - stay.start;
				const wait = Math.max(0, stay.start - stay.arrive);
				const work = launchOrders ? 'DB read ' + elapsed + ' ms' : elapsed / 10 + ' lookups';
				const query = tape.record(
					stay.start,
					4,
					'read',
					key,
					work + ' · Wait ' + wait + ' ms',
					1,
					stay.end,
				);
				if (batch.readers && query) {
					// The fiber ends on admission even if SQL waits several
					// rounds for a lane. Service starts at the later mark.
					query.arrived = stay.arrive;
					queries.set(stay.id, { mark: query, wait });
				}
			}
		}
	}
	// A slow second lookup must not erase a real first handoff. These
	// transfers have no customer reply and remain absent from grading.
	for (const pending of model.pendingTransfers()) rememberQueries(pending.chain.queries, handoff(pending, tape));
	// Both branches retain the same customer even if just one clears the
	// SQL lane. Only actual service may run a motor. A waiting tray uses
	// the inbound fiber once, and never produces a delivery or a verdict.
	const open = new Map<number, { request: ReturnType<typeof crewRequest>; status: string[] }>();
	const remaining = new Map<number, (typeof traffic.stays)[number]>();
	for (const stay of traffic.stays) {
		if (stay.node === 'db' && stay.kind === 'read' && stay.end >= batch.duration && stay.arrive < batch.duration)
			remaining.set(stay.id, stay);
	}
	for (const visit of model.pendingParallel()) {
		const request = crewRequest(visit);
		rememberQueries(visit.queries, request);
		const status: string[] = [];
		open.set(visit.packet.id, { request, status });
		for (const { id, source } of visit.queries) {
			// One side can already be outside the rolling traffic window.
			const served = queries.get(id);
			const stay = served
				? { arrive: served.mark.at - served.wait, start: served.mark.at, end: served.mark.until }
				: remaining.get(id);
			if (!stay) continue;
			const { arrive: arrival, start } = stay;
			const key = Number(visit.packet.key);
			const readVia = source === 'list' ? 'clone' : 'filter';
			const name = source === 'list' ? 'Clone' : 'Filter';
			const reading = start < batch.duration;
			if (arrival < start) {
				const wait = tape.record(
					arrival, 4, 'wait', key, request.recipient + ' · ' + name + ' queued',
					reading ? undefined : 1, start,
				);
				if (wait) {
					wait.request = request;
					wait.readVia = readVia;
					wait.stage = 'Queued';
					wait.waitingFor = 'read';
				}
			}
			if (served) {
				served.mark.arrived = arrival;
				continue;
			}
			if (reading) {
				const mark = tape.record(
					start, 4, 'read', key, request.recipient + ' · ' + name + ' reading', 1, batch.duration,
				);
				if (mark) {
					mark.request = request;
					mark.readVia = readVia;
					mark.arrived = arrival;
					// An unfinished scan has no observed completion yet. One
					// that ends exactly at close already released the reader.
					if (stay.end !== undefined && stay.end > batch.duration) mark.stage = 'Processing';
				}
			}
			if (stay.end !== undefined && stay.end > batch.duration) status.push(name + (reading ? ' reading' : ' queued'));
		}
	}
	// Serial waits add. When the readers overlapped, only the branch
	// that determined the reply time can explain a late delivery.
	const waits = new Map<NonNullable<Mark['request']>, number>();
	for (const [id, { mark, wait }] of queries) {
		const origin = origins.get(id);
		if (!origin) continue;
		Object.assign(mark, origin);
		const request = origin.request;
		if (!request?.recipient) continue;
		mark.text = request.recipient + ' · ' + mark.text;
		if (wait && !overlapped.has(id)) waits.set(request, (waits.get(request) ?? 0) + wait);
	}
	for (const reply of tape.marks) {
		const { request, slip } = reply;
		if (reply.op !== 'reply' || reply.routeFault || !request?.recipient || !slip?.complete || !slip.lateByMs)
			continue;
		const wait = waits.get(request);
		// A scan may miss the deadline even with an empty queue.
		if (!wait || wait < slip.lateByMs) continue;
		reply.diagnosis = {
			pad: 4,
			summary: request.recipient + ' · DB wait ' + wait + ' ms · ' + slip.lateByMs + ' ms late',
		};
		reply.text += ' · PostgreSQL wait ' + wait + ' ms';
	}
	const missed = tape.marks.some((m) => m.slip && (m.slip.late || !m.slip.complete));
	for (const [id, entry] of requests) {
		const spans = cpu.get(id);
		if (spans) entry.readerWork = spans;
		const reader = entry.key;
		if (replies.has(id)) continue;
		const pending = open.get(id);
		const text = (stock || batch.orders ? 'Crew ' : 'Reader ') + (reader + 1) + ' · ' +
			(pending?.status.join(' · ') || 'still waiting at close');
		const held = tape.record(batch.duration, 1, 'wait', reader, text);
		if (pending && held) {
			held.request = pending.request;
			held.stage = 'Held';
			held.waitingFor = 'read';
			if (pending.status.length) held.diagnosis = { pad: 4, summary: text };
			if (!missed) tape.sample('onTime', held);
		}
	}
	const request = stock ? 'my complete kit' : launchOrders ? 'the latest ten launch receipts' : 'my current reading list';
	tape.clients = visits.map(({ reader, visit }) => visit.reading(
		(stock || batch.orders ? 'Crew ' : 'Reader ') + (reader + 1),
		'Send me ' + request + ' within ' + deadline + ' ms.',
	));
	const result = model.metrics();
	if (batch.orders) {
		const box = tape.marks.findLast((m) => m.slip && m.request);
		const duplicate = result['Duplicate IDs'] ?? 0;
		const savedRows = result['Saved rows examined'];
		if (box)
			tape.review = {
				box,
				note:
					result['List writes'] +
					' box updates · ' +
					(result['Database lookups'] ?? 0) +
					' DB lookups' +
					(savedRows !== undefined ? ' · ' + savedRows + ' box rows examined' : '') +
					(duplicate ? ' · ' + duplicate + ' duplicates merged' : ''),
			};
	}
	tape.count('onTime', Math.round(result['Timely current lists (%)'] * 100) / 100);
	tape.count('writes', result['List writes']);
	tape.count('longest', result['Longest update (ms)']);
	tape.count('pending', result['Pending updates']);
}
