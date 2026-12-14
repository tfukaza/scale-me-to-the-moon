import { operations, type ConstructionScenario, type ProcessingGraph, type Offer } from './kit';
const empty = (): ProcessingGraph => ({
	publish: [null, null, null, null],
	consume: [null, null, null, null],
	query: [null, null, null, null],
});
const local = Array<number>(8).fill(16);
function lists(
	title: string,
	counts: number[],
	writers: number[],
	burst: number,
	refresh: boolean,
	writes: number,
	delay: number,
	brief: string,
): ConstructionScenario {
	const visits: ConstructionScenario['visits'] = [];
	const records = writers.map((group, i) => {
		const at = 200 + 1800 * i;
		for (const offset of refresh ? [600, 1500] : [600])
			for (let target = 0; target < burst; target++) visits.push({ at: at + offset, target });
		return { at, row: { id: counts.length + i + 1, group, value: i + 1, target: -1, valid: true } };
	});
	return {
		title,
		brief,
		duration: 6000,
		records,
		visits,
		links: counts.map((n) => Array.from({ length: n }, (_, i) => n - i - 1)),
		service: 20,
		limit: 10,
		starter: {
			publish: ['expand', 'send', null, null],
			consume: ['append', 'ack', null, null],
			query: ['follow', 'read', null, null],
		},
		active: ['publish', 'consume', 'query'],
		palette: operations.filter((o) => o !== 'valid'),
		targets: { writes, delay, deadline: 200, percent: 95 },
	};
}
export const editions = [
	lists(
		'Quiet desks',
		local,
		[0, 1, 2],
		1,
		false,
		10,
		Infinity,
		'One reader visits after each new story. Spending a write per subscriber adds up.',
	),
	lists(
		'Local desks',
		local,
		[0, 1, 2],
		8,
		false,
		Infinity,
		500,
		'Eight readers open together. Each follows eight desks. Can the last reader see every new story in time?',
	),
	lists(
		'Wire service',
		[256, 16],
		[0, 1, 0],
		1,
		false,
		10,
		Infinity,
		'One publisher has 256 subscribers. A single reader visits after each story. Finish with an empty queue.',
	),
	lists(
		'Mixed audience',
		[...local, 256],
		[0, 8, 1],
		8,
		true,
		40,
		500,
		'Eight readers return twice per wave. Small desks reach 16 people. The wire service reaches 256. Keep every source visible.',
	),
];
const records: Offer[] = Array.from({ length: 7 }, (_, i) => ({
	at: 200 + i * 600,
	row: { id: i + 1, group: 1 + Math.floor(i / 2), target: 1 + Math.floor(i / 2), value: 10, valid: i !== 2 },
	fault: i === 0 ? 'before' : i === 1 ? 'after' : undefined,
}));
export const credits: ConstructionScenario = {
	title: 'Missing receipt',
	workers: 2,
	duration: 12000,
	records,
	links: [],
	visits: [],
	active: ['consume'],
	palette: ['valid', 'append', 'once', 'group', 'pair', 'ack'],
	service: 1000,
	limit: 1,
	starter: { ...empty(), retry: 0, tries: 2, consume: ['ack', 'append', null, null] },
	targets: { writes: 6, delay: Infinity, deadline: 0, percent: 0 },
	brief:
		'Orders 1 and 2 belong to Maya. A crash interrupts the first write. The second loses its acknowledgement. Set aside the damaged order and award 10 points per valid purchase.',
};

export const recovery: ConstructionScenario = {
	...credits,
	title: 'Shard outage',
	brief:
		'Order 3 cannot reach its shard until 6 s. A damaged message is also retrying. Keep the same promises through both worker crashes.',
	records: Array.from({ length: 7 }, (_, i) => ({
		at: i < 3 ? 0 : 1000,
		row: { id: i + 1, group: 1 + Math.floor(i / 2), target: 1 + Math.floor(i / 2), value: 10, valid: i !== 6 },
		fault: i === 0 ? 'before' : i === 1 ? 'after' : undefined,
		offlineUntil: i === 2 ? 6000 : undefined,
	})),
};
