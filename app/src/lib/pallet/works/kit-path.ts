import { inspectOrder, piece, type Inspection } from '../../game/resources/order';
import type { Supply } from '../../game/resources/packing-slip';
import type { PacketLine, Route, Demand } from '../../game/resources/packet-line';
import { path, measurePath, type PathCard } from './path';
import { socket, type Port } from './fitting';
import type { Line } from './types';

const pin = socket<Route>();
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
function sorter(field: 'writeToB' | 'readToB', title: string): Port<Route> {
	const choices = Array.from({ length: 16 }, (_, i): [string, number] => [
		families.filter((_, j) => i & (1 << j)).length + ' / 4',
		i,
	]);
	return {
		...pin(
			1,
			field,
			title,
			'Selected stamps go to B when connected. Others go to A. Each wave repeats cone, fins, nozzle, capsule.',
			...choices,
		),
		symbols: families.map((name, part) => ({ name, part, reach: 2 })),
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
function inspect(trial: PacketLine, card: PathCard) {
	const complete = new Set<Demand>();
	const saves = new Map<number, { name: string; order: Inspection }>();
	for (const [d, mark] of trial.blocked) {
		const revision = d.put ?? d.expect ?? 1;
		Object.assign(mark, inspectOrder(unpack(manifest(d.key, revision), d.key, revision), []));
	}
	for (const { demand: d, at, via, origin, row, mark, echoed } of trial.received) {
		const elapsed = at - d.at;
		const revision = d.put ?? d.expect ?? row?.version ?? 1;
		const wanted = unpack(manifest(d.key, revision), d.key, revision);
		// A returned parcel is no proof of a save. A write receipt identifies
		// the parts actually committed, and a read returns a fresh clone.
		const actual = !echoed && row ? unpack(row.contents, row.key, row.version, via) : [];
		const result = inspectOrder(wanted, actual, elapsed, card.limit);
		Object.assign(mark, result);
		const split = card.load.secondary !== undefined && card.load.lag === undefined;
		const shelf =
			origin === 1
				? 'SQLite'
				: origin === card.load.edge
					? 'Cache'
					: split
						? origin === 2
							? 'Owner A'
							: 'Owner B'
						: origin === card.load.secondary
							? 'Replica'
							: 'PostgreSQL';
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
		if (d.put && !echoed && row) saves.set(d.key, { name: shelf + ' v' + row.version, order: result.order });
		const stamp = split && d.parcel ? families[d.parcel.stamp] + ' stamp · ' : '';
		const save = !d.put ? saves.get(d.key) : undefined;
		if (save)
			mark.input = {
				label: 'Last save',
				text: 'Kit ' + (d.key + 1) + ' · ' + stamp + 'Save receipt · ' + save.name,
				order: save.order,
			};
		const prior = save && (split || !result.slip.complete) ? 'Saved at ' + save.name + ' → ' : '';
		mark.text =
			(d.editor ? 'Rae · ' : '') +
			'Kit ' +
			(d.key + 1) +
			' · ' +
			stamp +
			prior +
			action +
			need +
			' · ' +
			Math.round(elapsed * 100) / 100 +
			' ms' +
			(result.slip.late ? ' · late' : '');
		if (result.slip.complete) complete.add(d);
		else mark.op = 'drop';
	}
	return complete;
}

interface Brief {
	title: string;
	brief: string;
	lesson: string;
}
const cards: PathCard[] = [];
function chapter(id: string, goals: Brief[], shape?: (base: PathCard) => Pick<PathCard, 'sockets' | 'start'>) {
	const original = path.cards.filter((c) => c.id === id);
	for (const [i, goal] of goals.entries()) {
		const base = original[i];
		const requests = base.load.requests.map((d) => ({
			...d,
			parcel: {
				initial: manifest(d.key, 1),
				stamp: templates[d.key % templates.length][0],
				load: d.put ? manifest(d.key, d.put) : undefined,
			},
		}));
		cards.push({
			...base,
			...goal,
			...shape?.(base),
			cargo: 'order',
			load: { ...base.load, requests },
			pads: [{ kind: 'client', name: 'Launch dock' }, ...base.pads.slice(1)],
		});
	}
}
chapter(
	'first-server',
	[
		{
			title: 'The new nozzle',
			brief:
				'Rae brings a nozzle to replace the fins. Wire the dock, Node.js and PostgreSQL. Return a save receipt and two copies of the new kit within 80 ms each.',
			lesson:
				'A loaded tray changed the row. Two empty trays came back with clones. The save and the trip back to Rae are separate operations.',
		},
	],
	(base) => ({
		sockets: [base.sockets[0], base.sockets[1], incoming, outgoing, base.sockets[2]],
		start: [0, 0, 0, 0, 1],
	}),
);
chapter('catalog', [
	{
		title: 'Twelve different kits',
		brief:
			'Twelve crews each want their own kit in 90 ms. A disk lane can make one clone at a time. Find the first late pallet.',
		lesson: 'Independent lookups used several disk lanes at once. Each clone still took the same service time.',
	},
	{
		title: 'Twenty empty trays',
		brief:
			'Twenty crews arrive together. Return each kit within 185 ms with at most ten open connections. Where does the last tray wait?',
		lesson:
			'PgBouncer limits the pallets inside PostgreSQL. A tight pool moves waiting upstream and can leave disk lanes idle.',
	},
]);
chapter(
	'guestbook',
	[
		{
			title: 'The overnight handoff',
			brief:
				'One host, two shifts. Save the new nozzle and clone it for the morning crew within 70 ms each. Give back the rented server.',
			lesson:
				'Node.js could reach its own SQLite file after the rental ended. Another host would need a path to the same data.',
		},
	],
	(base) => ({
		sockets: [
			{
				...base.sockets[0],
				title: 'Kit storage',
				help: 'Store and clone in the same SQLite file on this host or use PostgreSQL over fiber.',
			},
			base.sockets[1],
		],
		start: base.start,
	}),
);
chapter('morning-edition', [
	{
		title: 'Two shelves',
		brief:
			'Rae saves a nozzle while six visitors ask for samples. They accept either kit. Serve every tray within 64 ms.',
		lesson:
			'A replica needs stock and a route for empty trays. It can keep serving the fins kit while the writer saves the nozzle.',
	},
	{
		title: 'Rae checks her work',
		brief:
			'Keep the 64 ms promise. Visitors still accept either kit, but Rae needs the new nozzle on her first read.',
		lesson:
			'The creator’s receipt identified a read that could not tolerate lag. A separate route protected it while the public kept using a copy.',
	},
]);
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
			'A single printed ticket must now give out the new kit. Serve both waves within 75 ms each and use at most two origin reads.',
		lesson: 'A purge on save made room for a fresh clone. The next miss still needed an origin read.',
	},
	{
		title: 'The museum order',
		brief:
			'The museum kept both tickets. After the change it requests fins, nozzle, fins. Return the exact kit on each ticket in 80 ms.',
		lesson:
			'Edition keys kept two separate rows. Clearing a cache alone could never recover an overwritten original.',
	},
]);
chapter(
	'sharding',
	[
		{
			title: 'Two owners',
			brief:
				'Eight kits arrive in repeating stamp order. Store them, then serve four reads within 72 ms each. Each tray must find its own kit.',
			lesson:
				'Splitting ownership let both disks write in parallel. A lookup needed the same stamp rule as the write. Replication alone would leave one writer.',
		},
	],
	(base) => ({
		sockets: [
			{
				...base.sockets[0],
				title: 'PostgreSQL B',
				options: ['Unwired', 'Connect'],
				help: 'Attach a second independent owner. Set both stamp filters at Node.js.',
			},
			sorter('writeToB', 'Loaded → B'),
			sorter('readToB', 'Empty → B'),
		],
		start: [0, 0, 0],
	}),
);
chapter('blog', [
	{
		title: 'The hot kit',
		brief:
			'A rush wants fins, then a second rush wants the new nozzle. Serve every tray within 85 ms and use at most four origin reads.',
		lesson:
			'A short expiry cost extra reads. A long one kept the old kit past the correction. The interval between waves mattered.',
	},
	{
		title: 'Three kits, two slots',
		brief: 'The order is kit 1, 2, 1, 3, 1. Find two hits in a two-slot Redis shelf. Each tray has 90 ms.',
		lesson:
			'Reading kit 1 renewed its place under LRU. FIFO would evict the oldest arrival even after it had just been used.',
	},
]);
export const kitPath: Line<PathCard> = {
	cards,
	run: (card, pins, seed) => measurePath(card, pins, seed, (t) => inspect(t, card)),
};
