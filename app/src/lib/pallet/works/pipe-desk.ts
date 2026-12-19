import { intake, roofGrid, roofTiles, roofWidth } from '../../game/resources/node-program';
import { inspectOrder, piece, requestSlip } from '../../game/resources/order';
import { stockRoute, type Route } from '../../game/resources/packet-line';
import { pipeColors } from './blueprint-catalog';
import { bindBoard } from './catalog';
import { deck, fit, socket, wired, type Port } from './fitting';
import { measureValues, type ValueOrder } from './keyed-values';
import { programFor, programPins, programReplay, programSockets, type Roof } from './roof-program';
import type { Line, Mark, OrderCard, Receipt } from './types';

type Field = 'owner';
type Settings = Route & { keyFields: readonly Field[] };
interface PipeBoard extends OrderCard {
	readonly orders: readonly ValueOrder<Field>[];
	readonly sockets: readonly Port<Settings>[];
	readonly roof: Roof;
	readonly targets: { readonly saves: number; readonly pickups: number };
}

const dock = 0, app = 1, db = 2;
const pin = socket<Settings>();
const controls = [
	wired(app, pin(dock, 'inlet', 'Public fiber', 'Connect the dock to Node.js.', ['Loose', false], ['Fiber', true])),
	wired(db, pin(app, 'db', 'Database fiber', 'Connect Node.js to PostgreSQL.', ['Loose', false], ['Fiber', true]), 'target'),
	pin(app, 'keyFields', 'Storage key', 'Use the same drawer address for saves and pickups.',
		['Shared slot', []], ['Pilot account', ['owner']]),
];
const roof: Roof = { offset: controls.length, width: roofWidth, speed: 4, options: { openService: true, settings: [2] } };
const rae = { fields: { owner: 'Rae' }, clientId: 'rae' };
const bo = { fields: { owner: 'Bo' }, clientId: 'bo' };
const purple = pipeColors.indexOf('Purple'), green = pipeColors.indexOf('Green');
const card: PipeBoard = {
	id: 'pipe-desk', goal: 1, title: 'The pipe desk',
	promise: '2 save receipts · 3 matching pickups',
	brief: 'Rae sends a purple pipe design to the lunar repair desk. Build a web app that saves it and sends a copy when she comes back. Bo needs his own green pipe.',
	lesson: 'Both pilots got their own pipe. A save receipt confirms a committed row. Pickups use the same account key. Check Customers for both results.',
	pads: deck(['client', 'Launch dock'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql']),
	cargo: 'order',
	sockets: [...controls, ...programSockets<Settings>(app, roofTiles, undefined, roof.options)],
	start: [0, 0, 0, ...programPins(roofGrid({ [roofWidth]: intake }), undefined, roof.options)],
	roof,
	orders: [
		{ at: 0, ...rae, save: purple },
		{ at: 150, ...rae, expect: purple },
		{ at: 300, ...bo, save: green },
		{ at: 450, ...rae, expect: purple },
		{ at: 600, ...bo, expect: green },
	],
	targets: { saves: 2, pickups: 3 },
};

const cargo = (value?: number) => value === undefined ? [] : [
	{ ...piece(0, 'pipe', value + 1), cargo: pipeColors[value] },
];
const nameOf = (value: number) => pipeColors[value].toLowerCase() + ' pipe';

const play: Line<PipeBoard>['run'] = (board, pins, seed) => {
	const program = programFor(board.roof, pins);
	const { keyFields, ...route } = fit<Settings>({ ...stockRoute, program, keyFields: [] }, board.sockets, pins);
	const { line, requests, labels, visits, receipts, arrivals } =
		measureValues(board.orders, keyFields, seed, route, pipeColors);
	const clients: NonNullable<Receipt['clients']>[number][] = [];
	let saves = 0, pickups = 0;
	let missedSave: Mark | undefined, missedPickup: Mark | undefined, last: Mark | undefined;
	for (const [submission, demand] of requests.entries()) {
		const { order, value, expected, source, ok } = receipts[submission];
		const { visit, input } = visits.get(demand)!;
		const panelName = order.fields.owner;
		const save = 'save' in order;
		const address = panelName + ' · Pipe';
		const request = { ...requestSlip(input.at, save ? 'Update' : 'Read', 'Blueprint', address,
			save ? cargo(order.save) : []), recipient: panelName };
		const reply = arrivals.get(demand);
		const outcome = reply?.mark ?? line.blocked.get(demand) ?? input;
		const identity = { id: visit.clientId, start: input.at, submission };
		input.request = request;
		input.visit = outcome.visit = identity;
		outcome.request = request;
		const actual = reply?.echoed ? undefined : value;
		Object.assign(outcome, inspectOrder(cargo(expected), cargo(actual)));
		const confirmation = save && ok;
		const other = source?.owner;
		const committed = save && line.contacts.get(demand)?.some(mark => mark.op === 'write' && mark.completesService);
		const result = confirmation ? 'The save receipt arrived.'
			: !save && ok && actual !== undefined ? 'I got my ' + nameOf(actual) + '.' : undefined;
		const failure = reply
			? !save && actual !== undefined && expected !== undefined
				? 'I got ' + (other && other !== panelName ? other + '’s ' : 'a ') + nameOf(actual) + '. I asked for my ' + nameOf(expected) + '.'
				: save ? 'I never got a save receipt.' : 'PostgreSQL returned no matching pipe.'
			: committed ? 'PostgreSQL saved the pipe. The receipt stopped before it reached the dock.'
				: save ? 'I never got a save receipt.' : 'I never got a pipe.';
		outcome.deliverySummary = result ?? failure;
		if (reply) {
			outcome.roundTripMs = reply.at - input.at;
			if (confirmation) outcome.stage = 'Save receipt';
			outcome.text = result ?? failure;
		}
		if (!ok) outcome.diagnosis = { pad: reply && !save ? db : outcome.pad, summary: reply ? failure : outcome.text };
		clients.push({ ...visit.reading(panelName,
			save ? 'Confirm the save of my ' + nameOf(order.save) + '.'
				: expected === undefined ? 'Send a copy of my saved pipe.' : 'Send a copy of my ' + nameOf(expected) + '.',
			result, ok ? undefined : failure), submission });
		if (save) {
			if (ok) saves++;
			else missedSave ??= outcome;
		} else if (ok) pickups++;
		else missedPickup ??= outcome;
		last = outcome;
	}
	const review = missedSave ?? missedPickup ?? last;
	const marks = line.marks;
	const focus = (mark: typeof review) => mark && marks.indexOf(mark);
	return {
		marks, clients,
		duration: Math.ceil(line.now + 35),
		checks: [
			{ name: 'Save receipts', value: saves, target: board.targets.saves, focus: focus(missedSave) },
			{ name: 'Matching pickups', value: pickups, target: board.targets.pickups, focus: focus(missedPickup) },
		],
		review: review && { box: review, note: review.deliverySummary, onlyHere: true },
		program: programReplay(board.roof, program, route, line, [app]),
		keyedTable: {
			pad: db, name: 'pipes', keyLabel: 'Storage key', valueLabel: 'Pipe variant',
			addresses: labels.map(fields => fields.join(' / ') || 'Shared slot'),
			snapshots: marks.flatMap(mark => mark.pad === db && mark.completesService && mark.op === 'write' && mark.shelf
				? [{ at: mark.at, rows: mark.shelf }] : []),
		},
		fitted: [{}, { tier: route.api }, { tier: route.disks, offline: !route.db, initialShelf: line.initialShelves[0] }],
	};
};

export const pipeDesk = {
	...bindBoard(card, play),
	key: 'kits/pipe-desk/1',
	rank: 'Tutorial',
	chapter: 'Your first web app',
	level: 1,
	total: 1,
};
