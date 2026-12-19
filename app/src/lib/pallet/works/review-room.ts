import { roofWidth, roofTiles, fork, origin } from '../../game/resources/node-program';
import { juniorLine } from './junior-line';
import { workClass, type LineCard, type StationPlan, type Work } from './line-core';
import { programPins, programSockets } from './roof-program';
import { profileGoal, type Scenario } from './scenario';

const [opening, late, early] = juniorLine.cards.filter((card) => card.id === 'render-farm');
const [reserved, lend, borrow, extra] = opening.sockets;
const staffing = [
	{
		...reserved, title: 'Priority slots', options: ['Shared', '1 on B', '2 on B'],
		help: 'Share three slots, or split the queues. B takes priority stamps and A takes normal ones.',
	},
	{
		...lend, title: 'Idle A', options: ['Wait', 'Help B'],
		help: 'With separate queues, A can pick up a priority job when no normal jobs are waiting.',
	},
	{
		...borrow, title: 'Idle B', options: ['Wait', 'Help A'],
		help: 'With separate queues, B can take normal jobs when idle. A slot finishes anything it starts.',
	},
	{
		...extra,
		help: 'Three slots cost $29/hr. Each extra slot adds $6/hr and joins B when the queues split.',
	},
];
const roof = { offset: staffing.length, width: roofWidth, speed: 4, options: { broker: true, standardLabel: 'Final' } };
const sockets = [...staffing, ...programSockets<StationPlan>(0, roofTiles, undefined, roof.options)];

// The artists submit complete kits. Five reviewers take turns asking for
// previews, each making one request per second during a group review.
const artists = [
	{ id: 'artist-1', name: 'Lena' }, { id: 'artist-2', name: 'Hugo' },
	{ id: 'artist-3', name: 'Cora' }, { id: 'artist-4', name: 'Jin' },
	{ id: 'artist-5', name: 'Ada' },
];
const reviewers = [
	{ id: 'reviewer-1', name: 'Mina' }, { id: 'reviewer-2', name: 'Eli' },
	{ id: 'reviewer-3', name: 'Kai' }, { id: 'reviewer-4', name: 'Nora' },
	{ id: 'reviewer-5', name: 'Paz' },
];

function review(card: LineCard, title: string, followup: string, brief: string, sorted = true) {
	if (card.load.mode !== 'jobs') throw new Error('Expected Blender jobs');
	const batch = card.load;
	let preview = 0, final = 0;
	const work = batch.work.map(job => ({
		...job,
		customer: workClass(job) === batch.priority ? reviewers[preview++ % reviewers.length] : artists[final++],
	}));
	const pins = programPins(fork(
		{ kind: 'filter', direction: 0, match: sorted ? '0' : undefined, found: 0, miss: 3 },
		origin, { ...origin, priority: true },
	), undefined, roof.options);
	return profileGoal<LineCard>(juniorLine.run, {
		...card, id: 'review-room-roof', title, brief, sockets, roof,
		load: { ...batch, work },
		promise: card.promise ?? '95% in 1.5 s · 4 by 20 s · $35/hr',
		fixed: { ...card.fixed, discipline: 'strict' },
		links: [[0, 1], [1, 2], [1, 3]],
		start: [...card.start, ...pins],
		goals: [...card.goals, ['confirmed', 'Queue receipts', card.load.work.length]],
	}, followup);
}

function fifthFinal(card: LineCard): LineCard {
	if (card.load.mode !== 'jobs') throw new Error('Expected Blender jobs');
	const { work, priority } = card.load;
	const finals = work.filter((job) => workClass(job) !== priority);
	const model = finals[0];
	const key = Math.max(...work.map((job) => job.key)) + 1;
	const parts = model.box!.payload.map((part) => ({ ...part, key }));
	const fifth: Work = { ...model, key, box: { wanted: parts, payload: parts } };
	const delay = 5000;
	const previews = work.filter((job) => workClass(job) === priority).map((job) => ({
		...job, at: job.at + delay, expiry: job.expiry! + delay,
	}));
	return {
		...card,
		goal: 4,
		promise: '95% in 1.5 s · 5 by 20 s · $29/hr',
		lesson: 'The first six seconds leave time to finish a long render before anyone asks for a preview. Sharing that time can save the cost of an extra slot.',
		start: [1, 1, 0, 1],
		load: { ...card.load, duration: card.load.duration + delay, work: [...finals, fifth, ...previews] },
		goals: [card.goals[0], ['other', 'Finals by 20 s', 5], ['lease', 'Lease', 29, true, '$/hr']],
	};
}

export const reviewRoom: Scenario = {
	id: 'review-room',
	rank: 'Junior',
	title: 'The review room',
	premise: 'Kite Works needs nose cone previews while Blender renders whole kits. Return a RabbitMQ receipt for every job. A Blender slot finishes its current job before taking another.',
	goals: [
		review(opening, 'The first preview', 'Four finals take 6 s each. Who can pick up a 500 ms preview at 2 s?',
			'Four finals arrive together. From 2 s, one preview arrives each second. The Filter chooses which Call stamps each job. On the service floor, RabbitMQ can split three slots between stamps.', false),
		review(late, 'The whole team checks', 'Five previews a second from 14 to 17 s. Can an idle Blender slot help?',
			'Four finals arrive at 0 s. Demand rises from one to five previews/s from 14 to 17 s. Who has finished their six-second jobs by then? Three slots cost $29/hr. Each extra costs $6/hr.'),
		review(early, 'An early review', 'Five previews a second arrive from 6 to 9 s, while finals still run.',
			'Move the same rush of five previews/s to 6–9 s. Four finals still need 6 s each. Which queue does each free slot check first? Extra slots join B when the queues split.'),
		review(fifthFinal(early), 'One last final', 'A fifth final joins the queue, but previews start at 7 s.',
			'Five 12-part finals arrive at 0 s. Cone previews start at 7 s and rise to five/s from 11 to 14 s. Blender needs 500 ms per part. Keep the deadlines on $29/hr.'),
	],
};
