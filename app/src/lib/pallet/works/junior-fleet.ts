import { fleet, type FleetCard } from './fleet';
import { growthCards, type GrowthCard } from './fleet-growth';
import { clusterCards, type ClusterCard } from './fleet-cluster';
import { calendarCards, type CalendarCard } from './fleet-calendar';
import type { Line, Socket } from './types';

// The same placement, migration and calendar positions use different loads.
// Preserve the original socket identities across goals for carrying a design.
const parts = [0, 1, 2, 3, 4];
const assemblies = { kind: 'assembly', wanted: parts, contents: parts, msPerPart: 2000 } as const;
const web = { kind: 'lookup', model: 'Sky', parts: [0, 1, 2], revision: 1 } as const;
const disk = { kind: 'row', wanted: [3, 5], contents: [3, 5] } as const;
type ClusterOrder = [title: string, brief: string, shipment: NonNullable<ClusterCard['shipment']>];
const loads: Record<string, ClusterOrder[]> = {
	'shared-machine': [
		[
			'One urgent launch',
			'At 1 s one five-part package arrives. Finish by 6.1 s. One Pod handles the whole package. Drag across Assembler to request Pods or H1 to size them. One slot takes 10 s. Four take 5 s.',
			{ ...assemblies, due: 6100 },
		],
		[
			'Ten launches',
			'Ten packages arrive at 1 s. Each Pod works on one at a time. Drag across Assembler to request Pods and across H1 to share ten slots. Finish all ten by 12 s.',
			{ ...assemblies, due: 12000 },
		],
	],
	'keep-three': [
		[
			'A host goes dark',
			'170 crews a second want a Sky blueprint within 200 ms. Each host fits two Node.js Pods. H1 loses power at 6 s. Power returns at 12 s, then H1 takes 8 s to boot.',
			web,
		],
		[
			'A zone goes dark',
			'160 crews a second want a Sky blueprint within 200 ms. H1 uses zone A. The zone loses power from 6 to 12 s. Affected hosts need another 8 s to boot.',
			web,
		],
	],
	'recover-data': [
		[
			'Find package 17',
			'Save a capsule and solar array as package 17 at 2 s. Read it at 6 and 10 s. PostgreSQL restarts at 4 s. Kubernetes replaces its Pod at 7 s.',
			disk,
		],
		[
			'Find the disk',
			'Save package 17 at 2 s. H1 in zone A loses power from 5 to 11 s. At 8 s the replacement writer must recover both parts on H2.',
			disk,
		],
	],
	'opening-night': [
		[
			'Launch window',
			'Sky blueprint reads jump from 40 to 320 per second at 8 s and fall at 16 s. H1 fits one Pod. H2 fits three and charges during boot. Each read has 200 ms.',
			web,
		],
		[
			'A surprise launch',
			'The rush comes early. Handle 320 Sky blueprint reads per second from 5 to 21 s. Allow 200 ms per read. Keep the rental bill under control.',
			web,
		],
	],
};
const sockets = new Map<Socket, ClusterCard['sockets'][number]>();
function cluster(card: ClusterCard): ClusterCard {
	const [title, brief, shipment] = loads[card.id][card.goal - 1];
	const assembly = shipment.kind === 'assembly';
	return {
		...card,
		title,
		brief,
		shipment,
		cargo: 'order',
		pads: card.pads.map((pad, i) => {
			// A Pod template keeps its platform; the assembler runs on it.
			if (assembly && i === 1) return { ...pad, name: 'Assembler', type: pad.type === 'pod-template' ? pad.type : 'celery' as const };
			if (!assembly && !i) return { ...pad, name: 'Crews' };
			return pad;
		}),
		sockets: card.sockets.map((port) => {
			if (!sockets.has(port))
				sockets.set(port, {
					...port,
					help: port.help
						.replace('FFmpeg', 'assembler')
						.replaceAll('file', 'package')
						.replace('seat checks', 'reads'),
				});
			return sockets.get(port)!;
		}),
		lesson: card.lesson.replaceAll('file', 'package'),
		targets: card.targets.map(([key, name, ...rest]) => [
			key,
			name.replace('First file', 'First package').replace('Files', 'Packages').replace('Rows', 'Packages'),
			...rest,
		]),
	};
}

const transfer: Record<string, string[]> = {
	'hash-ring': [
		'Four disks hold 800 rocket blueprints. Preview a fifth disk. Compare the stamps that change owner under each map. The copy timer is parked.',
		'Preview a fifth disk. Reduce the gap between largest and smallest inventories without moving too many blueprints. The copy timer is parked.',
		'The fifth disk is wired. Copy at 1 s while crews revise a blueprint every second. Verify and switch before the rush at 22 s. Return the current parts on every read.',
	],
	'growing-pains': [
		'Three disks and one spare serve 800 blueprints. Start copying at 1 s alongside customer reads. Keep every revision and switch to verified owners by 18 s.',
	],
};
function growth(card: GrowthCard): GrowthCard {
	return {
		...card,
		cargo: 'order',
		parts: [0, 1, 2],
		brief: transfer[card.id][card.goal - 1],
		lesson: card.lesson.replace('moved link', 'moved blueprint').replace('premiere', 'launch'),
		targets: card.targets.map(([key, name, ...rest]) => [
			key,
			name.replace('Wrong redirects', 'Wrong blueprints'),
			...rest,
		]),
	};
}

type CalendarOrder = [title: string, brief: string, part: number];
const periods: Record<string, CalendarOrder[]> = {
	'room-to-grow': [
		[
			'Day four',
			'Crews need two capsule lots an hour, six on days 4–5. One lot needs one host-hour from two Pods. Rentals take six hours and Pods need one more.',
			3,
		],
	],
	'second-rush': [
		[
			'Two orders',
			'Send seven lots of fins an hour on days 4–6 and 8–9, two otherwise. Each host handles 1.12 lots an hour with half its slots on workers. Publish within four hours.',
			1,
		],
	],
	'buy-or-rent': [
		[
			'A short production run',
			'Make two nozzle lots an hour for a month and four more on days 6–10. A lot takes one host-hour. Rentals cost 8 credits per day. Purchases arrive two weeks later.',
			2,
		],
		[
			'A whole season',
			'Four nozzle lots an hour for 90 days. Each takes one host-hour. Compare rental at 8 credits per day, contract coverage and purchased machines.',
			2,
		],
	],
	'hosting-bill': [
		[
			'Month-end inventory',
			'Three tank lots an hour, eight in the last five days of each 30-day month. Each host handles 1.12 lots an hour with 60% on workers. Publish within eight hours.',
			4,
		],
	],
};
function calendar(card: CalendarCard): CalendarCard {
	const [title, brief, lot] = periods[card.id][card.goal - 1];
	return {
		...card,
		title,
		brief,
		lot,
		cargo: 'order',
		pads: card.pads.map((p, i) =>
			!i ? { ...p, name: 'Orders' } : i === 1 && card.pads[4]?.kind === 'replica' ? { ...p, name: 'Assembly' } : p,
		),
	};
}
export const juniorFleet: Line<FleetCard> = {
	cards: [...clusterCards.map(cluster), ...calendarCards.map(calendar), ...growthCards.map(growth)],
	run: fleet.run,
};
