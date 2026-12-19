import { keyOf, pairBy } from '../../game/resources/package-store';
import { packPage } from '../../game/resources/packing-slip';
import { messageHopMs } from '../../game/traffic';
import type { Joint, Mark } from '../../game/packet-mark';
import { socket, fit, deck as bench, type Port } from './fitting';
import { Trial } from './records-core';
import type { Application, Line, OrderCard, Receipt } from './types';
type Pin = 'position' | 'stamp' | 'all';
type Field = 'position' | 'stamp' | 'band';
interface Settings {
	left: Pin;
	right: Pin;
	fields?: readonly Field[];
}
interface Piece {
	id: number;
	stamp: number;
	position: number;
	band?: number;
}
interface JoinCard extends OrderCard {
	sockets: readonly Port<Settings>[];
	left: readonly Piece[];
	right: readonly Piece[];
	required: readonly (readonly [number, number])[];
}
const coupling = socket<Settings>();
const jaw = (side: 'left' | 'right', title: string) =>
	coupling(
		1,
		side,
		title,
		'The press connects every pair whose selected marks agree. Same stamp gives every part the same mark.',
		['Position', 'position'],
		['Same stamp', 'all'],
		['Connector', 'stamp'],
	);
const twin: JoinCard = {
	cargo: 'assemblies',
	id: 'rocket-kits',
	goal: 3,
	title: 'Twin engines',
	brief:
		'Fit one blue diamond and one gold circle engine. Tanks and nozzles arrive in different orders. Ship exactly the two matching pairs.',
	lesson:
		'An equality join compares a key from each input. Repeated keys can multiply the output. Arrival order cannot guarantee compatibility.',
	pads: bench(['client', 'Launch dock'], ['app', 'Node.js', 'nodejs'], ['store', 'Tanks'], ['store', 'Nozzles']),
	sockets: [jaw('left', 'Tank key'), jaw('right', 'Nozzle key')],
	start: [0, 0],
	left: [
		{ id: 1, stamp: 0, position: 0 },
		{ id: 2, stamp: 1, position: 1 },
	],
	right: [
		{ id: 3, stamp: 1, position: 0 },
		{ id: 4, stamp: 0, position: 1 },
	],
	required: [
		[1, 4],
		[2, 3],
	],
};
const fields: readonly Field[] = ['position', 'stamp', 'band'];
const toggles = ['Position', 'Connector', 'Stripes'];
const masks = Array.from({ length: 1 << fields.length }, (_, mask): [string, readonly Field[]] => [
	toggles.filter((_, i) => mask & (1 << i)).join(' + ') || 'All pairs',
	fields.filter((_, i) => mask & (1 << i)),
]);
const spare: JoinCard = {
	...twin,
	title: 'The spare nozzle',
	brief:
		'Ship a blue diamond engine with one stripe and a gold circle engine with two. Leave the spare nozzle behind.',
	lesson:
		'A compound key checks the connector and batch together. A shared connector alone also picks up the spare. Comparing delivery position loses valid matches.',
	sockets: [
		{
			...coupling(
				1,
				'fields',
				'Compare marks',
				'Fit a gauge for each mark to compare. Every fitted gauge must agree. With none fitted the press tries every pair.',
				...masks,
			),
			toggles,
		},
	],
	start: [2],
	left: [
		{ id: 1, stamp: 0, band: 0, position: 0 },
		{ id: 2, stamp: 1, band: 1, position: 1 },
	],
	right: [
		{ id: 3, stamp: 1, band: 1, position: 0 },
		{ id: 5, stamp: 0, band: 1, position: 1 },
		{ id: 4, stamp: 0, band: 0, position: 2 },
	],
};
const shape = (n: number) => (n ? 'gold circle' : 'blue diamond');
function name(p: Piece) {
	return shape(p.stamp) + (p.band === undefined ? '' : p.band === 0 ? ' · 1 stripe' : ' · 2 stripes');
}
function stampKey(field: Pin) {
	if (field === 'all') return () => 'same';
	const pick = keyOf<Piece>([field]);
	return (item: Piece) => field + pick(item);
}
function diagnose(l: Piece, r: Piece, plan: Settings, matched: boolean, wanted: boolean) {
	const title = 'Tank ' + (l.position + 1) + ' × nozzle ' + (r.position + 1);
	if (matched) {
		if (wanted) return title + ' · Fits';
		const conflict =
			l.stamp !== r.stamp ? 'connectors differ' : l.band !== r.band ? 'stripe counts differ' : 'unrequested pair';
		return title + ' · Key matched · ' + conflict;
	}
	if (!plan.fields && plan.left !== plan.right) return title + ' · Skipped · Different kinds of marks';
	// Explain a skip using a gauge that is actually fitted, even when several marks differ.
	const field = plan.fields?.find((field) => l[field] !== r[field]) ?? plan.left;
	const reason =
		field === 'position' ? 'positions differ' : field === 'stamp' ? 'connectors differ' : 'stripe counts differ';
	return title + ' · Skipped · ' + reason;
}
function join(c: Application<JoinCard>, pins: readonly number[], seed: number): Receipt {
	const plan = fit<Settings>({ left: 'position', right: 'position' }, c.sockets, pins);
	const trial = new Trial(seed);
	const compound = plan.fields && keyOf<Piece>(plan.fields);
	const pairs = pairBy(c.left, c.right, compound ?? stampKey(plan.left), compound ?? stampKey(plan.right));
	const width = 1 + Math.max(...c.right.map((r) => r.id));
	const code = (a: number, b: number) => a * width + b;
	const expected = c.required.map(([l, r]) => code(l, r)).sort((a, b) => a - b);
	const actual: number[] = [];
	const selected = new Set(pairs.map(({ left, right }) => code(left.id, right.id)));
	const attachments: Joint[] = [];
	let ready = 0;
	trial.mark(0, 1, 'read', 0, 'Order two assemblies', 0);
	for (const [side, rows] of [c.left, c.right].entries())
		for (const part of rows) {
			const at = 12 + side * 14 + part.position * 36;
			const mark = trial.mark(
				at,
				2 + side,
				'read',
				part.id,
				'Clone ' + name(part) + ' · position ' + (part.position + 1),
				1,
				at + 10,
			);
			mark.component = side ? 2 : 4;
			mark.connector = part.stamp;
			mark.band = part.band;
			const arrive = at + 10 + messageHopMs;
			ready = Math.max(ready, arrive);
			const loaded = trial.mark(
				arrive,
				1,
				'work',
				part.id,
				(side ? 'Nozzle' : 'Tank') + ' · ' + name(part),
				2 + side,
				arrive + 2,
			);
			loaded.component = mark.component;
			loaded.connector = part.stamp;
			loaded.band = part.band;
		}
	// Set up the jig while the parts arrive. Each comparison occupies the press
	// for 2 ms, followed immediately by a 40 ms stroke if the gauges agree.
	const gate = Math.max(92, ready);
	let omitted: Mark | undefined, unwanted: Mark | undefined;
	for (const l of c.left)
		for (const r of c.right) {
			const id = code(l.id, r.id),
				matches = selected.has(id),
				wanted = expected.includes(id);
			const joint: Joint = {
				left: l.stamp,
				right: r.stamp,
				leftBand: l.band,
				rightBand: r.band,
				tank: l.position,
				nozzle: r.position,
				well: l.position * 3 + r.position,
				matches,
				wanted,
				details: diagnose(l, r, plan, matches, wanted),
			};
			const at = trial.lanes.reserve(1, gate, 2);
			const review = trial.mark(
				at,
				1,
				'work',
				id,
				matches
					? 'Send tank ' + (l.position + 1) + ' and nozzle ' + (r.position + 1) + ' to the press'
					: joint.details,
				undefined,
				at + 2,
			);
			review.comparison = joint;
			if (!matches) {
				if (wanted) omitted ??= review;
				continue;
			}
			const time = trial.lanes.reserve(1, at + 2, 40);
			const work = trial.mark(time, 1, 'work', id, joint.details, undefined, time + 40);
			work.pair = joint;
			if (!joint.wanted) unwanted ??= work;
			trial.at(time + 40, () => {
				attachments.push(joint);
				actual.push(id);
			});
		}
	const finish = trial.lanes.free(1) + messageHopMs;
	trial.at(finish, () => {
		const slip = packPage(
			expected,
			actual.sort((a, b) => a - b),
			() => 'primary',
			finish,
			500,
		);
		const reply = trial.mark(
			finish,
			0,
			'reply',
			0,
			slip.matched + ' correct pairs · ' + actual.length + ' shipped · ' + slip.extras.length + ' incompatible',
			1,
		);
		reply.assemblies = attachments;
		reply.slip = slip;
		trial.count('matched', slip.matched);
		trial.count('wrong', slip.extras.length);
	});
	const receipt = trial.finish(
		[
			['matched', 'Matching pairs', expected.length],
			['wrong', 'Unwanted pairs', 0, true],
		],
		finish + 65,
	);
	const focus = unwanted ?? omitted;
	if (focus) for (const check of receipt.checks) check.focus = receipt.marks.indexOf(focus);
	return receipt;
}
export const joins: Line<JoinCard> = { cards: [twin], extra: new Map([[twin, spare]]), run: join };
