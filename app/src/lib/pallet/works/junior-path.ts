import type { Route } from '../../game/resources/packet-line';
import { socket } from './fitting';
import { packPath, kitPath, type KitCard } from './kit-path';
import { path } from './path';
import type { Line } from './types';

const pin = socket<Route>();
const base = (id: string) => path.cards.filter((c) => c.id === id);
const lease = (target: number) => ({ metric: 'budget' as const, target, max: true });
// Three Node.js platforms behind the load balancer (pad 4).
const hostPads = [1, 3, 5];
const hosts = base('app-outages');
const platformTools = [
	...hostPads.map((pad) => {
		const socket = pin(
			pad,
			'api',
			'Clone workers',
			'Fit one clone worker per CPU. A platform loses all its workers together. The load balancer alternates live platforms. Each CPU costs 2 credits.',
			['Empty', 0],
			['1 CPU', 1],
			['2 CPUs', 2],
			['4 CPUs', 4],
		);
		return { ...socket, coreSizes: socket.parts.map((part) => part.api!) };
	}),
	hosts[0].sockets[2],
];
const outages = hosts.map((card, i) =>
	packPath({
		...card,
		title: i ? 'Launch window' : 'Three platforms',
		showQuery: true,
		brief: i
			? 'Now 12 crews arrive 10 ms apart. Clone every kit in 100 ms through each outage. Share PostgreSQL across hosts. Spend 28 credits at most, 2 per CPU and 3 per disk lane.'
			: 'Each server platform goes offline in turn. Serve five kits in 95 ms each in every run. A worker needs 30 ms before PostgreSQL. Spend 7 credits, 2 per CPU and 3 per disk lane.',
		lesson: i
			? 'Surviving workers still share PostgreSQL. Compare the slowest wave with the disk wait. An idle CPU cannot shorten a queue on the disk.'
			: 'A second worker on the first platform disappears with it. A worker on another platform can reach the same kits during maintenance.',
		load: { ...card.load, hostPads },
		limit: i ? 100 : 95,
		pads: [...card.pads, { name: 'Server platform 3', kind: 'app', type: 'nodejs' as const }],
		links: [...(card.links ?? []), [4, 5]],
		aisles: [[0], [4], [1, 3], [5, 2]],
		sockets: platformTools,
		start: i ? [1, 1, 0, 0] : [1, 0, 0, 0],
		check: [...card.check, lease(i ? 28 : 7)],
	}),
);

const updates = base('breaking-news');
const [confirm, refuse, promote] = updates;
const sync = packPath({
	...confirm,
	title: 'Two signed copies',
	brief:
		'Two crews replace rocket parts. Both sites must store each complete kit before the crew gets its receipt. Allow 180 ms each.',
	lesson:
		'Replica at ACK shows which parts were already on the other shelf when the receipt came back. A later copy cannot protect an earlier promise.',
});
const cut = packPath({
	...refuse,
	title: 'A cut between sites',
	brief:
		'Fiber fails from 75 to 250 ms. Refuse the isolated kit before saving. Confirm both other replacements at both sites in 180 ms each, without timeouts.',
	lesson:
		'A timeout can leave a local change behind. Refusal before the write leaves the original kit intact.',
});
const handoff = packPath({
	...promote,
	title: 'The last lease',
	brief:
		'Confirm both copies of kit 1. Refuse an edit during the 150–230 ms cut. The writer vanishes at 260 ms. Clone kit 1 and accept a new edit without overlapping leases. Allow 180 ms each.',
	lesson:
		'The surviving shelf had the parts, but it needed the write lease too. Waiting for expiry left only one possible writer.',
});

const uplink = base('request-path');
const fittings = [
	...uplink[0].sockets,
	pin(
		0,
		'sendSlots',
		'Send buffer',
		'Includes the pallet being sent. Each space here costs one credit. A dropped pallet never reaches the server platform.',
		['2 places', 2],
		['4 places', 4],
		['8 places', 8],
	),
];
const ports = uplink.map((card, i) =>
	packPath({
		...card,
		title: ['The launch uplink', 'Eight together', 'A smaller grant'][i],
		brief: [
			'Ten loaded pallets arrive 12 ms apart. Get a save receipt for each within 85 ms. Watch the send buffer at the dock and the waiting rack at the server platform.',
			'Eight loaded pallets arrive together. Save all eight in 150 ms. The sender must hold them before transmission. How many wait for a worker?',
			'Same eight at once, same 150 ms. Spend at most 23 credits. Disk costs 3, CPUs 2 each, every buffer or rack space 1. The 24, 12 and 6 ms ports cost 2, 4 and 8.',
		][i],
		lesson: [
			'The adapter sends one kit at a time. A faster adapter can move the wait from the dock to a busy worker.',
			'A send buffer kept the burst at the dock. At the server platform either a free worker or a rack position lets a pallet enter.',
			'The receiver can trade waiting space for parallel workers. A faster port still needs space for the entire burst at the sender.',
		][i],
		sockets: fittings,
		start: [
			[0, 0, 0, 0],
			[2, 1, 0, 1],
			[2, 2, 2, 2],
		][i],
		load: i === 2 ? uplink[1].load : card.load,
		check: [
			{ metric: 'overflow', target: 0, max: true },
			{ metric: 'refused', target: 0, max: true },
			card.check[0],
			...(i === 2 ? [lease(23)] : []),
		],
	}),
);

// A second wave reaches the same serializer as the first. No reservation
// or state reset separates an old copy, a save and a read of the new kit.
const keys = [0, 1, 2, 3];
const mixed = packPath({
	...ports[2],
	title: 'Before and after',
	promise: '12 trips · 150 ms each · 23 credits',
	brief:
		'Four crews each request a copy, then send a replacement in the same burst. At 48 ms all four request the new kit. Return eight copies and four save receipts within 150 ms each. Keep the 23-credit grant.',
	lesson:
		'The old copies came back while the dock was still sending replacements. A rack absorbed the burst, but only more workers could clear the next four requests in time.',
	start: [1, 0, 1, 2],
	load: {
		...ports[2].load,
		requests: [
			...keys.flatMap((key) => [{ at: 0, key, expect: 1 }, { at: 0, key, put: 2 }]),
			...keys.map((key) => ({ at: 48, key, expect: 2 })),
		],
	},
	check: [
		{ metric: 'overflow', target: 0, max: true },
		{ metric: 'refused', target: 0, max: true },
		{ metric: 'good', target: 12 },
		lease(23),
	],
});

const midnight = base('midnight-drop');
const rushTools = [uplink[0].sockets[1], ...midnight[0].sockets];
const rush = midnight.map((card, i) =>
	packPath({
		...card,
		title: i ? 'A replacement at dawn' : 'Twenty different kits',
		brief: i
			? 'Two crowds ask for the same kit. The second needs the new nozzle. Serve every order in 85 ms, at most three origin reads and 14 credits. CPU 2, lane 3, Redis 2.'
			: 'Clone twenty different kits in 210 ms each. Keep at most ten connections and spend 20 credits. CPU 2, lane 3, Redis 2.',
		lesson: i
			? 'Keeping the first clone avoided a read but kept the old fins too. Eviction on save made space for the new nozzle.'
			: 'A cache cannot reuse twenty distinct addresses. Watch the disk and pool waits for the same pallet after changing the connection limit.',
		showQuery: true,
		sockets: rushTools,
		startWithCache: i !== 0,
		start: [2, ...card.start],
		check: [...card.check, lease(i ? 14 : 20)],
	}),
);
const diagnosis = base('on-call').map((card, i) =>
	packPath({
		...card,
		title: i ? 'Saturday shift' : 'Weekday shift',
		brief:
			'Clone ten kits within 82 ms each. Spend at most 8 credits, 2 per CPU and 3 per disk lane. ' +
			(i
				? 'Same orders, new service times. Where does the weekday build fall behind?'
				: 'Follow a late clone back to the longest wait.'),
		lesson: i
			? 'The workers had cycles to spare. A second disk lane cleared the new backlog without paying for both upgrades.'
			: 'PostgreSQL had gaps between lookups. A second worker let the server platform hand off the next pallet sooner.',
		showQuery: true,
	}),
);

export const juniorPath: Line<KitCard> = {
	cards: [...outages, sync, cut, handoff, ...ports, ...rush, ...diagnosis],
	extra: new Map([[ports[2], mixed]]),
	run: kitPath.run,
};
