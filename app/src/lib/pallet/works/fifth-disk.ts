import { mount } from './fitting';
import { growthRun, type GrowthCard, type Transfer } from './fleet-growth';
import { juniorFleet } from './junior-fleet';
import { profileGoal, type Scenario } from './scenario';

const [planning, balancing, migration] = juniorFleet.cards.filter(
	(card): card is GrowthCard => card.id === 'hash-ring' && card.kind === 'growth',
);
const markerStops = [0, 0.2, 0.3, 0.5];
const marker = mount<Transfer>();
const sockets = [
	...Array.from({ length: planning.sources }, (_, i) => ({
		...marker(1, 'marker', 'Disk ' + (i + 1), 'Assign the front of this range to the new disk.',
			markerStops.map(cut => [cut ? Math.round(cut * 100) + '%' : 'Off', cut])),
		ownerControl: i,
	})),
	{ ...planning.sockets[2], ownerControl: 'copy' as const, options: ['3 / 100 ms', '12 / 100 ms'] },
	{ ...planning.sockets[3], ownerControl: 'catch' as const },
	{ ...planning.sockets[4], ownerControl: 'verify' as const },
	{ ...planning.sockets[5], ownerControl: 'switch' as const },
];
const installation = {
	markerStops, sockets,
	links: [[0, 1], [1, 2], [1, 3]],
	readers: [{ id: 'crew-rae', name: 'Rae' }, { id: 'crew-sol', name: 'Sol' }],
} as const;

function goal(card: GrowthCard, followup: string, boardId = 'fifth-disk-map') {
	return profileGoal<GrowthCard>(growthRun, {
		...card, ...installation, id: boardId,
		targets: [...card.targets, ['assigned', 'Blueprints on disk 5', 120]],
	}, followup);
}

export const fifthDisk: Scenario = {
	id: 'fifth-disk',
	rank: 'Junior',
	title: 'The fifth disk',
	premise: 'Orbit Archive is adding a fifth disk for 800 rocket blueprints. Each stamp points to the next clockwise marker. An orange marker gives part of an old disk’s range to disk 5.',
	goals: [
		goal({
			...planning,
			title: 'Which stamps move?',
			promise: 'Move 120–240 blueprints',
			brief: 'Disk 5 needs at least 120 blueprints. There is time to move 240. Drag a marker around the server platform or tap its disk label. Which stamps can stay where they are? This is a dry run.',
			lesson: 'Each orange marker takes a range of stamps for the new disk. Only the blueprints in those ranges need to move.',
			start: [3, 3, 3, 3, 0, 0, 1, 1],
		}, 'Drag a marker around the server platform or tap its disk label to give disk 5 a share.'),
		goal({
			...balancing,
			title: 'Busy neighbors',
			promise: '120–240 moves · gap ≤ 80',
			brief: 'Keep the largest and smallest inventories within 80 blueprints. A crowded stretch of rail holds more stamps. Compare the counts as you slide the markers.',
			lesson: 'A disk can own several short ranges around a hash ring. These markers are called virtual nodes. Equal lengths can contain different numbers of stamps.',
			start: [3, 3, 0, 0, 0, 0, 1, 1],
		}, 'Can each of the five disks carry a fair share?'),
		goal({
			...migration,
			title: 'Moving day',
			promise: 'Verified by 22 s · 95% in 200 ms',
			brief: 'A snapshot starts at 1 s. Crews edit a moving blueprint every second. Replay edits after the snapshot arrives, check every version and switch reads by 22 s. Each command runs once.',
			lesson: 'A snapshot carries the version from when the copy began. Replay catches up with later edits and mirrors new ones. Check the versions before sending readers to the new disk.',
			start: [1, 1, 1, 1, 0, 0, 1, 1],
		}, 'Set the copy rate on the old disks, replay and check on disk 5, then switch at the server platform.'),
		goal({
			...migration,
			goal: 4,
			title: 'An early launch',
			promise: 'Verified by 9 s · 95% in 200 ms',
			brief: 'Crews request 18 blueprints every 100 ms. At 9 s that jumps to 27. Keep the inventory limits and switch to verified copies by then. Can you serve 95% in 200 ms without returning a stale revision?',
			lesson: 'A faster copy leaves more time for replay but can make readers wait behind snapshot work. Each marker changes how much you copy and which disk serves those readers after the switch.',
			start: [1, 1, 1, 1, 0, 2, 2, 2],
			surge: 9000,
			reads: [18, 27],
		}, 'Launch moved up. Where does a crew wait during the copy and after the switch?', 'fifth-disk-rush'),
	],
};
