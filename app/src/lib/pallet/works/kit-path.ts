import { attachment } from './local-bay';
import { compareKitEditions, inspectOrder, piece, requestSlip, type Inspection } from '../../game/resources/order';
import type { Supply } from '../../game/resources/packing-slip';
import type { PacketLine, Route, Demand } from '../../game/resources/packet-line';
import { buffer, path, measurePath, type PathCard, type PathSettings } from './path';
import { socket, type Port } from './fitting';
import { names as partNames } from './packages';
import type { Application, Line } from './types';

const pin = socket<Route>();
const mount = socket<PathSettings>();
const families = partNames.slice(0, 4);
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
	return pin(1, field, title, 'The Call sends the selected stamps to B. A receives the rest.', ...choices);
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
/** NGINX in front of the Node.js platforms. It alternates requests
 * between the live hosts wired to it, and replies return through it. */
const balancerPad = { kind: 'app', name: 'Load balancer', type: 'nginx' } as const;
export interface KitCard extends PathCard {
	showQuery?: boolean;
}
function shelfName(origin: number, load: KitCard['load'], split: boolean) {
	const hosts = load.hostPads;
	if (hosts?.includes(origin)) return hosts.length > 1 ? 'SQLite ' + (hosts.indexOf(origin) + 1) : 'SQLite';
	if (!hosts && origin === 1) return load.double === undefined ? 'SQLite' : 'SQLite 1';
	if (!hosts && origin === load.double) return 'SQLite 2';
	if (origin === load.edge) return 'Cache';
	if (split) return origin === (load.primary ?? 2) ? 'Owner A' : 'Owner B';
	return origin === load.secondary ? 'Replica' : 'PostgreSQL';
}
function inspect(trial: PacketLine, card: Application<KitCard>) {
	const complete = new Set<Demand>();
	const callers = new Map(card.load.requests.map((d, i) => [d, card.callers?.[i]]));
	const saves = new Map<number, { origin: number; name: string; host: string; order: Inspection }>();
	const split = card.load.secondary !== undefined && !card.fixed.copy && card.load.lag === undefined;
	const edge = card.load.edge !== undefined;
	function request(d: Demand) {
		const tag = (split || card.roof?.options?.stamps) && d.parcel ? ' · ' + families[d.parcel.stamp] + ' stamp' : '';
		const kind = d.ticket !== undefined ? ' · saved' : edge && !d.put ? ' · fixed' : '';
		const address = edge ? trial.address(d) + kind : String(d.key + 1) + tag;
		const cargo = d.put ? unpack(d.parcel?.load ?? 0, d.key, d.put) : [];
		const slip = { ...requestSlip(d.at, d.put ? 'Update' : 'Read', 'Package', address, cargo), recipient: callers.get(d)?.name };
		const input = trial.sends.get(d);
		if (input) input.request = slip;
		return slip;
	}
	// The dispatch carries just the client's payload. At inspection a
	// paired receipt owes two copies, while a promised refusal owes none.
	function expected(d: Demand, revision = d.put ?? d.expect ?? 1) {
		const caller = callers.get(d);
		if (caller?.refusal) return [];
		const bits = manifest(d.key, revision);
		const parts = unpack(bits, d.key, revision);
		if (caller?.replicated) parts.push(...unpack(bits, d.key, revision, 'secondary'));
		return parts;
	}
	for (const [d, mark] of trial.refusals) {
		mark.request = request(d);
		const caller = callers.get(d);
		const wanted = caller ? expected(d) : [];
		Object.assign(mark, inspectOrder(wanted, [], mark.at, d.at + (caller?.withinMs ?? card.limit)));
		if (caller && !caller.refusal)
			mark.diagnosis = { pad: mark.from ?? mark.pad, summary: 'Kit ' + (d.key + 1) + ' · save refused' };
	}
	for (const [d, mark] of trial.blocked) {
		mark.request = request(d);
		if (mark.routeFault?.kind === 'reply') mark.diagnosis = { pad: mark.pad, summary: 'Reply blocked at the server platform' };
		const missing = inspectOrder(expected(d), []);
		if (callers.get(d)?.refusal) missing.slip = { ...missing.slip, complete: false };
		Object.assign(mark, missing);
	}
	for (const { demand: d, at, via, origin, row, mark, echoed, host: server } of trial.received) {
		mark.request = request(d);
		const elapsed = at - d.at;
		mark.roundTripMs = elapsed;
		const revision = d.put ?? d.expect ?? row?.version ?? 1;
		const caller = callers.get(d);
		const wanted = expected(d, revision);
		// A returned parcel is no proof of a save. A write receipt identifies
		// the parts actually committed, and a read returns a fresh clone.
		const actual = !echoed && row ? unpack(row.contents, row.key, row.version, via) : [];
		const limit = caller?.withinMs ?? card.limit;
		// A second copy is an entitlement, never a hint on the packet.
		if (caller?.replicated && !caller.refusal) {
			const remote = trial.appliedAtReply.get(d);
			if (remote) actual.push(...unpack(remote.contents, remote.key, remote.version, 'secondary'));
			else mark.diagnosis = { pad: origin, summary: 'Kit ' + (d.key + 1) + ' · receipt before the second copy' };
		}
		// Compare the same absolute times as the visit and its grade.
		const result = inspectOrder(wanted, actual, at, d.at + limit);
		// An empty or echoed response is not the promised refusal either.
		if (caller?.refusal) {
			result.slip = { ...result.slip, complete: false };
			mark.diagnosis = { pad: origin, summary: 'Kit ' + (d.key + 1) +
				(row && !echoed ? ' · saved instead of refused' : ' · no refusal') };
		}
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
		const host = card.load.hostPads || card.load.double !== undefined ? card.pads[server].name + ' · ' : '';
		const address = edge ? ' · ' + trial.address(d) : '';
		const kitName = 'Kit ' + (d.key + 1);
		const subject = edge ? (d.put ? 'Save' : 'Read') + address : (d.editor ? 'Read after save · ' : '') + host + kitName;
		let contents = action + need;
		if (d.put && !echoed && row) {
			if ((result.slip.complete || caller?.refusal) && mark.op === 'reply') mark.stage = 'Save receipt';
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
			mark.diagnosis = { pad: origin, summary: d.put ? 'No save receipt' : 'Empty reply' };
		} else if (
			split &&
			save &&
			d.parcel &&
			!result.slip.complete &&
			save.origin !== origin
		) {
			const owner = shelfName(save.origin, card.load, split);
			mark.routeFault = { kind: 'owner', pad: server, destination: origin };
			mark.routeStamp = d.parcel.stamp;
			mark.diagnosis = {
				pad: server,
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
			const label = edge || d.editor ? subject : kitName;
			const kit = edge && d.parcel && compareKitEditions(result.order, d.parcel.stamp);
			let difference = source + ' v' + row.version + ' · need v' + d.expect;
			if (kit && kit.received.part === row.kitPart) {
				mark.order = kit.order;
				mark.stale = kit.stale;
				const got = partNames[kit.received.part].toLowerCase();
				const requested = partNames[kit.requested.part].toLowerCase();
				difference = `${source} ${got} v${kit.received.revision} · need ${requested} v${kit.requested.revision}`;
				contents = difference;
			}
			mark.diagnosis = { pad: origin, summary: label + ' · ' + difference };
		}
		const prior = save && (split || !result.slip.complete) ? 'Saved at ' + save.name + ' → ' : '';
		const query = trial.queries.get(d);
		if (
			!split && query && !d.put && !mark.diagnosis &&
			result.slip.complete && result.slip.lateByMs !== undefined
		) {
			// Follow this request's longest queue only when it covers the miss
			// on its own. Keep smaller waits visible on the same ticket.
			const waits = [
				{ place: 'App', pad: server, ms: query.appWait },
				{ place: 'Pool', pad: server, ms: query.poolWait },
				{ place: 'Disk', pad: origin, ms: query.diskWait },
			].filter((w) => w.ms > 0).sort((a, b) => b.ms - a.ms);
			const [longest, second] = waits;
			const late = result.slip.lateByMs;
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
				summary: subject + (result.slip.complete && !result.slip.late ? ' · Correct' : '') + ' · Origin read bypassed cache',
			};
		}
		let miss = '';
		// On a revisit, compare the requested edition to the shelf at read
		// time. The last save may have been for a different edition.
		if (probe && (!save || card.revisit)) {
			const stock = probe.stock.flatMap((row) => unpack(row.contents, row.key, row.version, 'cache'));
			const items = probe.stock.map((row) => row.code).join(' → ');
			const removed = probe.removed;
			if (removed) {
				miss = ' · ' + removed.reason + ' at ' + removed.at + ' ms';
				if (card.load.edge !== undefined && !mark.diagnosis) {
					mark.diagnosis = { pad: card.load.edge, summary: subject + miss + (query ? ' · origin read' : '') };
				}
			}
			mark.input = {
				label: 'Cache at read',
				text: probe.at + ' ms' + (removed ? address + miss : '') +
					(items ? ' · Next out first · ' + items : ' · Nothing live'),
				order: inspectOrder(stock, stock).order,
				empty: 'Empty shelf',
			};
		}
		mark.text =
			subject +
			' · ' +
			stamp +
			prior +
			contents +
			miss +
			' · ' +
			Math.round(elapsed * 100) / 100 +
			' ms' +
			(result.slip.late ? ' · late' : '') +
			(card.showQuery && query ? ' · ' + query.busy + ' busy at admission · ' + query.serviceMs + ' ms query' : '');
		if (d.put && card.fixed.copy && origin === (card.load.primary ?? 2)) {
			const remote = trial.appliedAtReply.get(d);
			const stock = remote ? unpack(remote.contents, remote.key, remote.version, 'secondary') : [];
			mark.input = {
				label: 'Replica at receipt',
				text: remote ? 'Applied v' + remote.version + ' before the receipt' : 'This change was still missing',
				order: inspectOrder(stock, stock).order,
				empty: 'No remote copy of this update yet',
			};
			mark.text += remote ? ' · both sites' : ' · local only';
		}
		if (result.slip.complete) complete.add(d);
		else if (caller?.replicated && row) mark.stage = 'Incomplete';
		// A stale copy reached the crew. Keep the actual delivery on the
		// cable and show the failed inspection at the receiving dock.
		else if (!d.put && actual.length) mark.op = 'reply';
		else if (mark.stage !== 'Save receipt') mark.op = 'drop';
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
	shape?: (base: PathCard) => Pick<PathCard, 'sockets'> & Partial<Pick<PathCard, 'pads' | 'start' | 'openReturn'>>,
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
				'A nozzle replaces the fins. Wire the dock, the server platform and PostgreSQL. Fit a Reply after the Call. Return a save receipt and two copies of the new kit within 80 ms each.',
			lesson:
				'A loaded tray changed the row. Two empty trays came back with clones. Saving the kit and returning the receipt are separate operations.',
		},
	],
	(base) => ({
		sockets: [
			base.sockets[0],
			{ ...base.sockets[1], title: 'DB link' },
		],
		openReturn: true,
		start: [0, 0],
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
			'Twelve crews arrive 15 ms apart. Return each kit in 90 ms. You have 14 lease credits. The server platform uses 8 and each PostgreSQL lane costs 3.',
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
			'All 20 crews arrive together. Return each kit in 350 ms. Same 14 credits, 8 for the server platform and 3 per lane. Where does the last tray wait?',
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
				help: 'This setting applies to every server platform. Each uses its own SQLite file or reaches the same PostgreSQL server over fiber.',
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
		'Both server platforms start with fins. A rolling deploy restarts Server platform 2 until 60 ms, so the first platform takes the save. Then the first platform restarts at 70 ms, so the load balancer sends the pickup to Server platform 2. What will it send back? Run, then compare Last save and Delivery. Each trip has 70 ms. No lease cap.',
	lesson:
		'The first platform saved the nozzle in PostgreSQL. The second could read the same row. Two local files that started alike had no way to share the edit.',
	pads: [
		overnight.pads[0],
		{ kind: 'app', name: 'Server platform', type: 'nodejs' as const },
		overnight.pads[2],
		{ kind: 'app', name: 'Server platform 2', type: 'nodejs' as const, settingsFrom: 1 },
		balancerPad,
	],
	links: [[0, 4], [4, 1], [4, 3]],
	fixed: { ...overnight.fixed, apps: 2, balanced: true, balancedFirst: true },
	// A rolling deploy: Node.js 2 restarts during the save, then Node.js
	// restarts after the save returns, before the pickup.
	load: { ...overnight.load, double: 3, balancer: 4, outages: [{ host: 1, start: 0, end: 60 }, { host: 0, start: 70, end: 400 }] },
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
				'Save a nozzle while six visitors ask for samples. They accept either kit. Serve every tray within 64 ms.',
			lesson:
				'The replica served fins while the primary saved the nozzle. The last visitor got the new kit. Which version would a tray with a save receipt get?',
		},
		{
			title: 'Read after save',
			requests: [...samples, { at: 101, key: 0, editor: true, expect: 2 }].sort((a, b) => a.at - b.at),
			brief:
				'A tray with a save receipt arrives at 101 ms. It needs the nozzle on its first read. Visitors still accept either kit. Keep every trip within 64 ms.',
			lesson:
				'The receipt routed the read to the primary while the replica still held fins. Step forward to see the last visitor receive a nozzle from the replica.',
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
	brief: 'Two pallets arrive together, twice. The tray with a receipt needs the new nozzle. Visitors accept either kit. The replica is provided. Budget 3 for disk, 2 per 1× floor and 1 per waiting place. A 2× CPU doubles the floor price.',
	lesson: 'A replica can split the reads only after the server platform accepts them. A waiting rack or a second floor admitted the pair. The save receipt still needed the primary.',
	sockets: [
		...edition.sockets,
		{ ...mount(1, 'api', 'Floors', 'One request per floor. Copies share the same host.',
			['1 floor', 1], ['2 floors', 2]), coreSizes: [1, 2], dial: true },
		buffer,
		{ ...mount(1, 'cpuSpeed', 'CPU speed', 'Faster processing per request. Disk and fiber time stay the same.',
			['1× CPU', 1], ['2× CPU', 2]), dial: true },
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
				'Eight saves, then four reads. Owner A takes every tray by default. Give some stamps to B. The Call uses separate ownership rules for saves and reads. Each trip has 72 ms.',
			lesson:
				'Splitting ownership let both disks write in parallel. A lookup needed the same stamp rule as the write. Replication alone would leave one writer.',
		},
	],
	(base) => ({
		pads: base.pads.map((pad, i) => (i === 2 ? { ...pad, name: 'PostgreSQL A' } : pad)),
		sockets: [
			{
				...base.sockets[0],
				title: 'PostgreSQL B',
				options: ['Unwired', 'Connect'],
				help: 'Attach a second independent owner to the server platform.',
			},
			sorter('writeToB', 'Loaded → B'),
			sorter('readToB', 'Empty → B'),
		],
		start: [0, 0, 0],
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
