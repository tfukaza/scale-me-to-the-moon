import type { Route } from '../../game/resources/packet-line';
import { socket } from './fitting';
import { packPath, kitPath, type KitCard } from './kit-path';
import { path } from './path';
import type { Line } from './types';

const pin = socket<Route>();
const base = (id: string) => path.cards.filter((c) => c.id === id);
const lease = (target: number) => ({ metric: 'budget' as const, target, max: true });
const hostPads = [1, 3, 4];
const hosts = base('app-outages');
const platformTools = [
	...hostPads.map((pad) => {
		const socket = pin(
			pad,
			'api',
			'Clone workers',
			'Fit one clone worker per CPU. A host loses all its workers together. The router alternates live hosts. Each CPU costs 2 credits.',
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
			: 'A, B and C go offline in turn. Serve five kits in 95 ms each in every run. A worker needs 30 ms before PostgreSQL. Spend 7 credits, 2 per CPU and 3 per disk lane.',
		lesson: i
			? 'Surviving workers still share PostgreSQL. Compare the slowest wave with the disk wait. An idle CPU cannot shorten a queue on the disk.'
			: 'A second worker on A disappears with A. A worker on another host can reach the same kits during maintenance.',
		load: { ...card.load, hostPads },
		pads: [
			card.pads[0],
			{ name: 'Node.js A', kind: 'app' },
			...card.pads.slice(2),
			{ name: 'Node.js C', kind: 'app' },
		],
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
		'Includes the pallet being sent. Each space here costs one credit. A dropped pallet never reaches Node.js.',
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
			'Ten loaded pallets arrive 12 ms apart. Get a save receipt for each within 85 ms. Watch the send buffer at the dock and the waiting rack at Node.js.',
			'Eight loaded pallets arrive together. Save all eight in 150 ms. The sender must hold them before transmission. How many wait for a worker?',
			'Same eight at once, same 150 ms. Spend at most 23 credits. Disk costs 3, CPUs 2 each, every buffer or rack space 1. The 24, 12 and 6 ms ports cost 2, 4 and 8.',
		][i],
		lesson: [
			'The adapter sends one kit at a time. A faster adapter can move the wait from the dock to a busy worker.',
			'A send buffer kept the burst at the dock. At Node.js either a free worker or a rack position lets a pallet enter.',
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

const midnight = base('midnight-drop');
const rushTools = [uplink[0].sockets[1], ...midnight[0].sockets];
const rush = midnight.map((card, i) =>
	packPath({
		...card,
		title: i ? 'A replacement at dawn' : 'Twenty different kits',
		brief: i
			? 'Two crowds ask for the same kit. The second needs the new nozzle. Serve every order in 85 ms, at most three origin reads and 14 credits. CPU 2, lane 3, Redis 2.'
			: 'Clone twenty different kits in 190 ms each. Keep at most ten connections and spend 20 credits. CPU 2, lane 3, Redis 2.',
		lesson: i
			? 'Keeping the first clone avoided a read but kept the old fins too. Eviction on save made space for the new nozzle.'
			: 'A cache cannot reuse twenty distinct addresses. Watch the disk and pool waits for the same pallet after changing the connection limit.',
		showQuery: true,
		sockets: rushTools,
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
			: 'PostgreSQL had gaps between lookups. A second worker let Node.js hand off the next pallet sooner.',
		showQuery: true,
	}),
);

export const juniorPath: Line<KitCard> = {
	cards: [...outages, sync, cut, handoff, ...ports, ...rush, ...diagnosis],
	run: kitPath.run,
};
