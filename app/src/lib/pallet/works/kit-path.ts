import { attachment } from './local-bay';
import { inspectOrder, piece, requestSlip, type Inspection } from '../../game/resources/order';
import type { Supply } from '../../game/resources/packing-slip';
import type { PacketLine, Route, Demand } from '../../game/resources/packet-line';
import { buffer, path, measurePath, type PathCard, type PathSettings, type StampTool } from './path';
import { socket, type Port } from './fitting';
import type { Line } from './types';

const pin = socket<Route>();
const mount = socket<PathSettings>();
const incoming = pin(
	1,
	'echoLoaded',
	'Loaded pallet',
	'The crew brings parts. An echo returns them immediately. A save leaves a new kit on the shelf and sends a receipt.',
	['Echo', true],
	['Store', false],
);
const outgoing = pin(
	1,
	'echoEmpty',
	'Empty pallet',
	'The tag asks for a kit. Clone leaves the original in storage and fills the tray.',
	['Echo', true],
	['Clone', false],
);
const families = ['Nose cone', 'Fins', 'Nozzle', 'Capsule'];
const waitLabel = (n: number) => (n < 0.01 ? '<0.01' : Math.round(n * 100) / 100) + ' ms';
function sorter(field: 'writeToB' | 'readToB', title: string): Port<Route> {
	const short = ['Cone', ...families.slice(1)];
	const choices = Array.from({ length: 16 }, (_, i): [string, number] => {
		const selected = short.filter((_, j) => i & (1 << j));
		const label =
			i === 0
				? 'None'
				: i === 15
					? 'All'
					: selected.length === 3
						? 'All but ' + short.find((_, j) => !(i & (1 << j)))
						: selected.join('+');
		return [label, i];
	});
	return {
		...pin(1, field, title, 'The Filter marks these stamps for B. A receives the rest.', ...choices),
		symbols: families.map((name, part) => ({ name, part, reach: 2 })),
	};
}

function routingModule(side: 'leftTool' | 'rightTool'): Port<PathSettings> {
	// Position 1 preserves both older fixed-purpose bays. The tool order
	// drives the visible inventory and the typed operations together.
	const tools: StampTool[] =
		side === 'leftTool' ? ['empty', 'filter', 'router'] : ['empty', 'router', 'filter'];
	const names = { empty: 'Empty', filter: 'Filter', router: 'Router' };
	const sprites = { empty: 0, filter: 1, router: 2 };
	const port = mount(
		1,
		side,
		side === 'leftTool' ? 'CPU 1' : 'CPU 2',
		'Fit either module here. The Filter marks stamps for B. The Router sends marked trays to B.',
		...tools.map((tool): [string, StampTool] => [names[tool], tool]),
	);
	return {
		...port,
		module: {
			input: 'stamp-cpu',
			tools,
			outputs: [2, 3],
			parts: port.options,
			sprites: tools.map((tool) => sprites[tool]),
		},
		legacyPin: 1,
	};
}

// The first shape is the permanent family stamp. A new edition replaces a
// component. Distinct keys can still have identical silhouettes.
const templates = [
	[0, 1],
	[1, 3],
	[2, 4],
	[3, 5],
];
function manifest(key: number, revision: number) {
	const [stamp, insert] = templates[key % templates.length];
	return (1 << stamp) | (1 << ((insert + revision - 1) % 6));
}
function unpack(bits: number, key: number, revision: number, via: Supply = 'primary') {
	const parts = [];
	for (let i = 0; i < 6; i++) if (bits & (1 << i)) parts.push(piece(i, key + 1, revision, via));
	return parts;
}
export interface KitCard extends PathCard {
	showQuery?: boolean;
}
function shelfName(origin: number, load: KitCard['load'], split: boolean) {
	if (origin === 1) return load.double === undefined ? 'SQLite' : 'SQLite A';
	if (origin === load.double) return 'SQLite B';
	if (origin === load.edge) return 'Cache';
	if (split) return origin === 2 ? 'Owner A' : 'Owner B';
	return origin === load.secondary ? 'Replica' : 'PostgreSQL';
}
function inspect(trial: PacketLine, card: KitCard) {
	const complete = new Set<Demand>();
	const saves = new Map<number, { origin: number; name: string; host: string; order: Inspection }>();
	const split = card.load.secondary !== undefined && !card.fixed.copy && card.load.lag === undefined;
	const edge = card.load.edge !== undefined;
	function request(d: Demand) {
		const tag = split && d.parcel ? ' · ' + families[d.parcel.stamp] + ' stamp' : '';
		const kind = d.ticket !== undefined ? ' · saved' : edge && !d.put ? ' · fixed' : '';
		const address = edge ? trial.address(d) + kind : String(d.key + 1) + tag + (d.editor ? ' · Rae' : '');
		const cargo = d.put ? unpack(d.parcel?.load ?? 0, d.key, d.put) : [];
		const slip = requestSlip(d.at, d.put ? 'Update' : 'Read', 'Package', address, cargo);
		const input = trial.sends.get(d);
		if (input) input.request = slip;
		return slip;
	}
	for (const [d, mark] of trial.blocked) {
		mark.request = request(d);
		if (mark.routeFault?.kind === 'unwired') {
			const input = d.put ? 'loaded' : 'empty';
			const output = card.sockets.findIndex((s) => s.pad === mark.pad && s.module?.input === input);
			if (output >= 0) mark.routeFault.output = output;
		}
		if (mark.routeFault?.kind === 'reply') {
			const output = card.sockets.findIndex((s) => s.pad === mark.pad && s.module?.input === 'return');
			if (output >= 0) {
				mark.routeFault.output = output;
				mark.diagnosis = { pad: mark.pad, summary: 'Reply blocked at Node.js' };
			}
		}
		const revision = d.put ?? d.expect ?? 1;
		if (trial.declined.has(d)) {
			mark.stage = 'Refused';
			Object.assign(mark, inspectOrder([], []));
		} else Object.assign(mark, inspectOrder(unpack(manifest(d.key, revision), d.key, revision), []));
	}
	for (const { demand: d, at, via, origin, row, mark, echoed } of trial.received) {
		mark.request = request(d);
		const elapsed = at - d.at;
		mark.roundTripMs = elapsed;
		const revision = d.put ?? d.expect ?? row?.version ?? 1;
		const wanted = unpack(manifest(d.key, revision), d.key, revision);
		// A returned parcel is no proof of a save. A write receipt identifies
		// the parts actually committed, and a read returns a fresh clone.
		const actual = !echoed && row ? unpack(row.contents, row.key, row.version, via) : [];
		const result = inspectOrder(wanted, actual, elapsed, card.limit);
		Object.assign(mark, result);
		const shelf = shelfName(origin, card.load, split);
		const action = echoed
			? d.put
				? 'Echo · no save receipt'
				: 'Returned empty'
			: !row
				? shelf + ' · no matching kit'
				: shelf + (d.put ? ' saved' : ' clone') + ' v' + row.version;
		const need =
			d.expect !== undefined && d.expect !== row?.version
				? ' · need v' + revision
				: !d.put && d.expect === undefined
					? ' · either edition'
					: '';
		const host =
			card.load.hostPads && mark.from !== undefined
				? 'Host ' + String.fromCharCode(65 + card.load.hostPads.indexOf(mark.from)) + ' · '
				: card.load.double === undefined
					? ''
					: mark.from === card.load.double
						? 'Host B · '
						: 'Host A · ';
		const address = edge ? ' · ' + trial.address(d) : '';
		if (d.put && !echoed && row) {
			if (result.slip.complete && mark.op === 'reply') mark.stage = 'Save receipt';
			saves.set(d.key, { origin, name: shelf + ' v' + row.version + address, host, order: result.order });
		}
		const stamp = split && d.parcel ? families[d.parcel.stamp] + ' stamp · ' : '';
		const save = !d.put ? saves.get(d.key) : undefined;
		if (save)
			mark.input = {
				label: 'Last save',
				text: save.host + 'Kit ' + (d.key + 1) + ' · ' + stamp + 'Save receipt · ' + save.name,
				order: save.order,
			};
		// The Filter may already be stamping another tray when this read returns.
		if (echoed) {
			const input = d.put ? 'loaded' : 'empty';
			const output = card.sockets.findIndex((s) => s.pad === origin && s.module?.input === input);
			if (output >= 0) {
				mark.routeFault = { kind: 'echo', pad: origin, output };
				mark.diagnosis = { pad: origin, summary: d.put ? 'Echo · no save receipt' : 'Echo · returned empty' };
			}
		} else if (
			split &&
			save &&
			d.parcel &&
			!result.slip.complete &&
			save.origin !== origin &&
			mark.from !== undefined
		) {
			const owner = shelfName(save.origin, card.load, split);
			mark.routeFault = { kind: 'owner', pad: mark.from, destination: origin };
			mark.routeStamp = d.parcel.stamp;
			mark.diagnosis = {
				pad: mark.from,
				summary: families[d.parcel.stamp] + ' · Saved at ' + owner + ' → Read at ' + shelf,
			};
		} else if (
			(via === 'cache' || (via === 'secondary' && !split) || (edge && via === 'primary')) &&
			row &&
			!d.put &&
			d.expect !== undefined &&
			row.version !== d.expect
		) {
			// The shelf may already have changed by the time this clone arrives.
			const source = via === 'cache' ? 'Cached' : shelf;
			const label = d.editor ? 'Rae' : via === 'primary' ? trial.address(d) : 'Kit ' + (d.key + 1) + address;
			mark.diagnosis = {
				pad: origin,
				summary: label + ' · ' + source + ' v' + row.version + ' · need v' + d.expect,
			};
		}
		const prior = save && (split || !result.slip.complete) ? 'Saved at ' + save.name + ' → ' : '';
		const query = trial.queries.get(d);
		if (
			!split && query && !d.put && !mark.diagnosis && mark.from !== undefined &&
			result.slip.complete && result.slip.late
		) {
			// Follow this request's longest queue only when it covers the miss
			// on its own. Keep smaller waits visible on the same ticket.
			const waits = [
				{ place: 'App', pad: mark.from, ms: query.appWait },
				{ place: 'Pool', pad: mark.from, ms: query.poolWait },
				{ place: 'Disk', pad: origin, ms: query.diskWait },
			].filter((w) => w.ms > 0).sort((a, b) => b.ms - a.ms);
			const [longest, second] = waits;
			const late = elapsed - card.limit;
			if (longest && longest.ms >= late && (!second || waitLabel(longest.ms) !== waitLabel(second.ms))) {
				const detail = waits.map((w, i) => w.place + (i ? ' ' : ' wait ') + waitLabel(w.ms)).join(' + ');
				mark.diagnosis = {
					pad: longest.pad,
					summary: `Kit ${d.key + 1} · ${detail} · ${waitLabel(late)} late`,
				};
			}
		}
		const probe = trial.probes.get(d);
		// An origin fetch after a miss is different from skipping the shelf.
		// Diagnose the route taken by this read, regardless of its grading.
		if (
			card.load.edge !== undefined && !d.put && !d.editor && !probe &&
			query && via === 'primary' && !mark.diagnosis
		) {
			mark.diagnosis = {
				pad: card.load.edge,
				summary: trial.address(d) + ' · Cache bypassed',
			};
		}
		let miss = '';
		if (probe && !save) {
			const stock = probe.stock.flatMap((row) => unpack(row.contents, row.key, row.version, 'cache'));
			const items = probe.stock.map((row) => row.code).join(' → ');
			const removed = probe.removed;
			if (removed) {
				miss = ' · ' + removed.reason + ' at ' + removed.at + ' ms';
				if (card.load.edge !== undefined && !mark.diagnosis) {
					mark.diagnosis = { pad: card.load.edge, summary: 'Kit ' + (d.key + 1) + miss + ' · origin read' };
				}
			}
			mark.input = {
				label: 'Cache at read',
				text: probe.at + ' ms · ' + (items ? 'Next out first · ' + items : 'Nothing live') + miss,
				order: inspectOrder(stock, stock).order,
				empty: 'Empty shelf',
			};
		}
		mark.text =
			(d.editor ? 'Rae · ' : !d.put && d.expect === undefined ? 'Visitor · ' : '') +
			host +
			'Kit ' +
			(d.key + 1) +
			address +
			' · ' +
			stamp +
			prior +
			action +
			need +
			miss +
			' · ' +
			Math.round(elapsed * 100) / 100 +
			' ms' +
			(result.slip.late ? ' · late' : '') +
			(card.showQuery && query ? ' · ' + query.busy + ' busy at admission · ' + query.serviceMs + ' ms query' : '');
		if (d.put && card.fixed.copy && origin === 2) {
			const remote = trial.appliedAtReply.get(d);
			const stock = remote ? unpack(remote.contents, remote.key, remote.version, 'secondary') : [];
			mark.input = {
				label: 'Replica at ACK',
				text: remote ? 'Applied v' + remote.version + ' before the receipt' : 'This change was still missing',
				order: inspectOrder(stock, stock).order,
				empty: 'No remote copy of this update yet',
			};
			mark.text += remote ? ' · both sites' : ' · local only';
		}
		if (result.slip.complete) complete.add(d);
		else mark.op = 'drop';
	}
	return complete;
}

export function packPath(base: KitCard): KitCard {
	const requests = base.load.requests.map((d) => ({
		...d,
		parcel: {
			stamp: templates[d.key % templates.length][0],
			load: d.put ? manifest(d.key, d.put) : undefined,
		},
	}));
	const initial = Array.from(new Set(requests.map((d) => d.key)), (key) => ({
		key,
		contents: manifest(key, 1),
		stamp: templates[key % templates.length][0],
	}));
	return {
		...base,
		cargo: 'order',
		load: { ...base.load, initial, requests },
		pads: [{ kind: 'client', name: 'Launch dock' }, ...base.pads.slice(1)],
	};
}

interface Brief extends Partial<
	Pick<KitCard, 'limit' | 'start' | 'check' | 'showQuery' | 'revisit' | 'promise'>
> {
	requests?: readonly Demand[];
	title: string;
	brief: string;
	lesson: string;
}
const cards: KitCard[] = [];
const extra = new Map<KitCard, KitCard>();
function chapter(
	id: string,
	goals: Brief[],
	shape?: (base: PathCard) => Pick<PathCard, 'sockets'> & Partial<Pick<PathCard, 'pads' | 'start' | 'moduleMs'>>,
) {
	const original = path.cards.filter((c) => c.id === id);
	const group = goals.map(({ requests: schedule, ...goal }, i): KitCard => {
		const base = original[i];
		return packPath({
			...base,
			...goal,
			...shape?.(base),
			load: { ...base.load, requests: schedule ?? base.load.requests },
		});
	});
	cards.push(...group);
	return group;
}
chapter(
	'first-server',
	[
		{
			title: 'The new nozzle',
			promise: 'Save once · Return 2 copies · 80 ms each',
			brief:
				'Rae brings a nozzle to replace the fins. Wire the dock, Node.js and PostgreSQL. Return a save receipt and two copies of the new kit within 80 ms each.',
			lesson:
				'A loaded tray changed the row. Two empty trays came back with clones. The save and the trip back to Rae are separate operations.',
		},
	],
	(base) => ({
		sockets: [
			base.sockets[0],
			{ ...base.sockets[1], title: 'DB link' },
			{ ...incoming, module: { input: 'loaded', sprites: [0, 1], parts: incoming.options } },
			{ ...outgoing, module: { input: 'empty', sprites: [0, 2], parts: outgoing.options } },
			{ ...base.sockets[2], module: { input: 'return', sprites: [3, 4], parts: base.sockets[2].options } },
		],
		start: [0, 0, 0, 0, 1],
	}),
);
const counterLease = { metric: 'budget', max: true, target: 14 } as const;
const [catalog] = chapter('catalog', [
	{
		title: 'Twelve different kits',
		promise: '12 kits · 90 ms each · 14 cr',
		check: [{ metric: 'good', target: 12 }, counterLease],
		showQuery: true,
		brief:
			'Twelve crews arrive 15 ms apart. Return each kit in 90 ms. You have 14 lease credits. Node.js uses 8 and each PostgreSQL lane costs 3.',
		lesson:
			'The first clone still took 32 ms to make. A second lane let the next crew start before it finished. More lanes would exceed the lease.',
	},
	{
		title: 'Twenty empty trays',
		promise: '20 at once · 350 ms each · 14 cr',
		limit: 350,
		start: [1, 0],
		check: [{ metric: 'good', target: 20 }, counterLease],
		showQuery: true,
		brief:
			'All 20 crews arrive together. Return each kit in 350 ms. Same 14 credits, 8 for Node.js and 3 per lane. Where does the last tray wait?',
		lesson:
			'PgBouncer held some trays outside PostgreSQL. Both lanes stayed busy and the last query took 32 ms. A single connection would leave a lane idle.',
	},
]);
const [overnight] = chapter(
	'guestbook',
	[
		{
			title: 'The overnight handoff',
			brief:
				'One host, two shifts. Save the new nozzle and clone it for the morning crew within 70 ms each. Give back the rented server.',
			lesson:
				'Both shifts used the same SQLite file on one host. What would the next crew get if a different host filled its tray?',
		},
	],
	(base) => ({
		sockets: [
			attachment({
				...base.sockets[0],
				title: 'Kit storage',
				help: 'This setting applies to every Node.js host. Each uses its own SQLite file or reaches the same PostgreSQL server over fiber.',
			}, 1, 'sqlite'),
			{ ...base.sockets[1], options: ['Rented', 'Released'] },
		],
		start: base.start,
	}),
);
// Same file mount and PostgreSQL lease as the overnight handoff.
extra.set(catalog, {
	...catalog,
	title: 'One file, twelve kits',
	brief: 'Twelve requests, 15 ms apart. Each has 90 ms. SQLite has one drive here. PostgreSQL has two.',
	lesson: 'The local file saved two trips but made every lookup wait for the same drive. Two remote drives kept up.',
	sockets: [
		{ ...overnight.sockets[0], parts: [{ embedded: false, disks: 2 }, { embedded: true, disks: 1 }] },
		overnight.sockets[1],
	],
	start: [1, 1],
	promise: '12 kits · 90 ms each',
	check: [{ metric: 'good', target: 12 }],
});
extra.set(overnight, {
	...overnight,
	title: 'The second host',
	brief:
		'Both hosts start with fins. A saves a nozzle. What will B send back? Run, then compare Last save and Delivery. Each trip has 70 ms. No lease cap.',
	lesson:
		'A saved the nozzle in PostgreSQL. B could read the same row. Two local files that started alike had no way to share the edit.',
	pads: [
		overnight.pads[0],
		{ kind: 'app', name: 'Node.js A' },
		overnight.pads[2],
		{ kind: 'app', name: 'Node.js B', settingsFrom: 1 },
	],
	fixed: { ...overnight.fixed, apps: 2 },
	load: { ...overnight.load, double: 3 },
	start: [1, 1],
	check: [{ metric: 'good', target: 2 }],
});
const withReceipt = pin(
	1,
	'editorCopy',
	'With receipt',
	'A tray carrying its save receipt can follow public reads or take a separate route to the primary.',
	['Primary', false],
	['Follow public', undefined],
);
withReceipt.receiptRoute = true;
// Leave one service slot free on either shelf for the check. The last
// visitor reaches the replica after the delayed copy has caught up.
const samples: Demand[] = [
	{ at: 0, key: 0, put: 2 },
	...[5, 37, 69, 133, 165, 229].map((at) => ({ at, key: 0 })),
];
const [, edition] = chapter(
	'morning-edition',
	[
		{
			title: 'Two shelves',
			start: [0, 0, 1],
			requests: samples,
			brief:
				'Rae saves a nozzle while six visitors ask for samples. They accept either kit. Serve every tray within 64 ms.',
			lesson:
				'The replica served fins while the primary saved the nozzle. The last visitor got the new kit. Which would Rae see with her save receipt?',
		},
		{
			title: 'Rae checks her work',
			requests: [...samples, { at: 101, key: 0, editor: true, expect: 2 }].sort((a, b) => a.at - b.at),
			brief:
				'Rae brings her save receipt at 101 ms. She needs the nozzle on that first read. Visitors still accept either kit. Keep every trip within 64 ms.',
			lesson:
				'Rae’s receipt sent her to the primary while the replica still held fins. Step forward to see the last visitor receive a nozzle from the replica.',
		},
	],
	(base) => ({ sockets: [base.sockets[0], base.sockets[1], withReceipt] }),
);
// The same CPU and waiting rack used by the launch uplink. Two readers
// now arrive at the same instant as a save and its later verification.
extra.set(edition, packPath({
	...edition,
	title: 'Two at the gate',
	promise: '8 kits · 64 ms each · 7 cr',
	brief: 'Two pallets arrive together, twice. Rae needs her new nozzle. Visitors accept either kit. The replica is provided. Budget 3 for disk, 2 per 1× floor and 1 per waiting place. A 2× CPU doubles the floor price.',
	lesson: 'A replica can split the reads only after Node.js accepts them. A waiting rack or a second floor admitted the pair. The save receipt still needed the primary.',
	sockets: [
		...edition.sockets,
		{ ...mount(1, 'api', 'Floors', 'One request per floor. Copies share the same host.',
			['1 floor', 1], ['2 floors', 2]), coreSizes: [1, 2], stackOnly: true, dial: true },
		buffer,
		{ ...mount(1, 'cpuSpeed', 'CPU speed', 'Faster processing per request. Disk and fiber time stay the same.',
			['1× CPU', 1], ['2× CPU', 2]), cpuSpeed: true, dial: true },
	],
	start: [1, 1, 1, 0, 0, 0],
	load: { ...edition.load, requests: [
		{ at: 0, key: 0, put: 2 }, { at: 0, key: 0 },
		{ at: 37, key: 0 }, { at: 69, key: 0 },
		{ at: 101, key: 0, editor: true, expect: 2 }, { at: 101, key: 0 },
		{ at: 165, key: 0 }, { at: 229, key: 0 },
	] },
	check: [
		{ metric: 'refused', target: 0, max: true }, { metric: 'good', target: 8 },
		{ metric: 'fresh', target: 1 }, { metric: 'budget', target: 7, max: true },
	],
}));
chapter('edge-cdn', [
	{
		title: 'One printed ticket',
		brief:
			'Six crews scan the same ticket for a fins kit. Return all six in 75 ms each with just one origin read.',
		lesson: 'The CDN kept a clone after the first miss. The remaining five copies came from that shelf.',
	},
	{
		title: 'A replacement nozzle',
		brief:
			'Two scans want fins. After a nozzle update, two more scan the same printed address for the nozzle. Allow 75 ms each and two origin reads.',
		lesson: 'A purge on save made room for a fresh clone. The next miss still needed an origin read.',
	},
	{
		title: 'The museum order',
		brief:
			'The museum kept both tickets. After the change it requests fins, nozzle, fins. Allow 80 ms each and two origin reads.',
		check: [
			{ metric: 'good', target: 4 },
			{ metric: 'saved', target: 3 },
			{ metric: 'fetches', target: 2, max: true },
		],
		lesson:
			'Two addresses kept both editions. The third scan reused the first copy. Clearing a cache could never recover an overwritten original.',
	},
]);
chapter(
	'sharding',
	[
		{
			title: 'Two owners',
			promise: '12 kits · 72 ms each',
			brief:
				'Eight saves, then four reads. Owner A takes every tray by default. A Filter marks stamps for B and a Router sends them there. Each trip has 72 ms.',
			lesson:
				'Splitting ownership let both disks write in parallel. A lookup needed the same stamp rule as the write. Replication alone would leave one writer.',
		},
	],
	(base) => ({
		moduleMs: { forward: 2.5, filter: 2.5, router: 2.5 },
		pads: base.pads.map((pad, i) => (i === 2 ? { ...pad, name: 'PostgreSQL A' } : pad)),
		sockets: [
			{
				...base.sockets[0],
				title: 'PostgreSQL B',
				options: ['Unwired', 'Connect'],
				help: 'Attach a second independent owner to Node.js.',
			},
			sorter('writeToB', 'Loaded → B'),
			sorter('readToB', 'Empty → B'),
			routingModule('leftTool'),
			routingModule('rightTool'),
			{
				...mount(
					1,
					'ownerLead',
					'Local lead',
					'Feed the Filter result into the Router.',
					['Disconnected', 'open'],
					['CPU 1 → 2', 'right'],
					['CPU 2 → 1', 'left'],
				),
				patch: { from: 3, to: 4, reversible: true },
				legacyPin: 1,
			},
		],
		start: [0, 0, 0, 1, 0, 0],
	}),
);
const [, revisit] = chapter('blog', [
	{
		title: 'The hot kit',
		brief:
			'A rush wants fins, then a second rush wants the new nozzle. Serve every tray within 85 ms and use at most four origin reads.',
		lesson:
			'A short expiry cost extra reads. A long one kept the old kit past the correction. The interval between waves mattered.',
	},
	{
		title: 'Three kits, two slots',
		revisit: true,
		brief: 'The order is kit 1, 2, 1, 3, 1. Find two hits in a two-slot Redis shelf. Each tray has 90 ms.',
		lesson:
			'Reading kit 1 renewed its place under LRU. FIFO would evict the oldest arrival even after it had just been used.',
	},
]);
const visits = revisit.load.requests;
extra.set(revisit, {
	...revisit,
	title: 'The other regular',
	brief:
		'The last crew now asks for kit 2. Keep two hits and five timely deliveries for 1, 2, 1, 3, 2. Each tray has 90 ms.',
	lesson:
		'The third visit protected kit 1 under LRU. FIFO kept kit 2 when the third kit arrived. The last order decides which retained copy earns another hit.',
	start: [1, 1, 0, 1],
	load: { ...revisit.load, requests: [...visits.slice(0, -1), { ...visits[1], at: visits.at(-1)!.at }] },
});
export const kitPath: Line<KitCard> = {
	cards,
	extra,
	run: (card, pins, seed) => measurePath(card, pins, seed, (t) => inspect(t, card)),
};
