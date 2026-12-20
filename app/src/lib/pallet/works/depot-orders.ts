import { roofWidth, roofTiles, roofGrid, intake, origin, reply } from '../../game/resources/node-program';
import type { Part } from '../../game/resources/assembly';
import type { TableRow } from '../../game/resources/query-table';
import { blueprintTypes } from './blueprint-catalog';
import { programPins, programSockets } from './roof-program';
import type { TableCard, TableSettings, TableVisit } from './table-program';

const query = {
	fields: [{ key: '*', label: 'All rows' }, { key: 'tank', label: 'Tank', cargo: 'tank' },
		{ key: 'nozzle', label: 'Nozzle', cargo: 'nozzle' }],
	limits: [0, 3, 5],
};
const roof = { offset: 1, width: roofWidth, speed: 4, query };
const equipment = {
	id: 'blueprint-depot', goal: 1, cargo: 'order', roof, indexPin: 0, kind: 'engine', part: 0, packetMs: 3.5,
	pads: [{ kind: 'client', name: 'Crews' }, { kind: 'app', name: 'Server platform', type: 'nodejs' as const }, { kind: 'store', name: 'PostgreSQL', type: 'postgresql' as const }],
	links: [[0, 1], [1, 2]],
	sockets: [{
		pad: 2, title: 'Ordered index', options: ['Scan', 'Tank', 'Nozzle'], dial: true, dialLabel: true,
		help: 'File rows by one field, newest first. Maintaining the index adds 9 ms to every save.',
		parts: [{}, { index: 'tank' }, { index: 'nozzle' }],
	}, ...programSockets<TableSettings>(1, roofTiles, query)],
} as const;

function starting(index: number, field: string, limit: number) {
	const grid = roofGrid({ 0: origin, 4: { kind: 'query', direction: 3, query: { field, limit } }, 5: reply, 6: reply, 8: intake });
	return [index, ...programPins(grid, query)];
}

const tanks = blueprintTypes.tank.variants;
const nozzles = blueprintTypes.nozzle.variants;
function engine(tank: string, nozzle: string): Part {
	return { kind: 'engine', slots: {
		tank: { kind: 'tank', variant: tank }, nozzle: { kind: 'nozzle', variant: nozzle },
		pipe: { kind: 'pipe', variant: 'Purple × 1' }, chamberA: { kind: 'chamber', variant: 'Standard' },
	} };
}
function plan(id: number, saved: number, tank: number, nozzle: number) {
	return { id, saved, tank: tanks[tank], nozzle: nozzles[nozzle], cargo: 'row:' + id + ':' + (tank + 1) + ':' + (nozzle + 1) };
}
const inventory = Array.from({ length: 60 }, (_, i) => plan(i + 1, i + 1, i % 3, i % 6 === 3 || i === 59 ? 1 : 0));
const opening = inventory.slice(0, 12);
const refits = [plan(5, 61, 1, 1), plan(8, 62, 0, 1), plan(12, 63, 0, 0), plan(11, 64, 0, 1)];
// The customers compare against the published catalog at dispatch, even
// if an edit failed or the installed database returned a shorter page.
const revised = [...inventory.filter(row => !refits.some(edit => edit.id === row.id)), ...refits];
function lookup(rows: readonly TableRow[], pilot: string, at: number, deadline: number, take: number,
	tank: string, nozzle?: string): TableVisit {
	return {
		pilot, deadline, label: 'Newest ' + take + ' · ' + tank + ' tank' + (nozzle ? ' + ' + nozzle + ' nozzle' : ''),
		request: {
			drawing: engine(tank, nozzle ?? nozzles[0]), at, take, match: nozzle ? ['tank', 'nozzle'] : ['tank'],
		},
		expected: rows.filter(row => row.tank === tank && (!nozzle || nozzle === row.nozzle))
			.sort((a, b) => b.saved - a.saved || b.id - a.id).slice(0, take),
	};
}
function updates(deadline: number): TableVisit[] {
	return refits.map(({ id, saved, cargo, tank, nozzle }) => ({
		pilot: 'Bo', deadline, label: 'Save cone #' + id,
		request: { at: 0, drawing: engine(tank, nozzle), save: { id, saved, cargo }, take: 1, match: [] },
		expected: [{ id, saved, cargo, tank, nozzle }],
	}));
}

export const depotRounds: { card: TableCard; followup?: string }[] = [
	{ followup: 'Find teal cones. Any nozzle fits.', card: {
		...equipment, title: 'A dozen cones', promise: 'Newest 3 · Standard tank · 60 ms',
		brief: 'Sol needs three teal cones for a Standard tank. Any nozzle fits. Tap Query Builder on the platform to choose which rows ride the lift.',
		lesson: 'Reply can reject a wrong tank, but each reject already traveled over the cable. Matching an extra part can also hide a plan Sol wanted.',
		rows: opening, visits: [lookup(opening, 'Sol', 0, 60, 3, tanks[0])], target: 1, start: starting(0, '*', 0),
	} },
	{ followup: 'Search 60 plans for three crews arriving 25 ms apart.',
		card: {
			...equipment, title: 'Search rush', promise: '3 lists · newest 5 by tank · 65 ms each',
			brief: 'Three crews arrive 25 ms apart. Each wants the five newest cones for its tank within 65 ms. Compare rows checked and packages sent. The table can keep one ordered index.',
			lesson: 'An index that matches the query lets PostgreSQL start at the right tank and stop after five matches. Limiting the packages alone left the whole shelf to scan.',
			rows: inventory, visits: ['Sol', 'Rae', 'Tao'].map((pilot, i) => lookup(inventory, pilot, 25 * i, 65, 5, tanks[i])),
			target: 3, start: starting(0, 'tank', 3),
		} },
	{ followup: 'Save four edits. Find Standard tanks at 100 ms.',
		card: {
			...equipment, title: 'Refit the fleet', promise: '4 saves in 70 ms · newest 5 in 120 ms',
			brief: 'Confirm all four edits within 70 ms. At 100 ms Sol asks for the five newest Standard tank matches. She can wait 120 ms. A row write takes 7 ms. Filing an index entry adds 9 ms.',
			lesson: 'Filing an index entry delayed every save. The longer read deadline let the depot scan while still returning all the new plans.',
			rows: inventory, visits: [...updates(70), lookup(revised, 'Sol', 100, 120, 5, tanks[0])],
			target: 5, start: starting(1, 'tank', 5),
		} },
	{ followup: 'Match Standard tanks with Reinforced nozzles. Look for gold on teal.',
		card: {
			...equipment, title: 'Two parts must fit', promise: '4 saves in 100 ms · newest 3 in 65 ms',
			brief: 'Repeat the four edits. At 100 ms Sol needs the three newest cones for a Standard tank and a Reinforced nozzle. Query Builder can match one or both parts. Reply checks both.',
			lesson: 'Three candidates can yield only two fits. Fetch extra candidates for Reply to check, or fit both keys in Query Builder to test both parts before the limit.',
			rows: inventory, visits: [...updates(100), lookup(revised, 'Sol', 100, 65, 3, tanks[0], nozzles[1])],
			target: 5, start: starting(0, 'tank', 5),
		} },
	{ followup: 'Match Standard tanks and nozzles. Look for teal without gold.',
		card: {
			...equipment, title: 'Back to standard', promise: '4 saves in 100 ms · newest 5 in 65 ms',
			brief: 'Bo needs the same four edits. At 100 ms Sol asks for the five newest cones with a Standard tank and a Standard nozzle. How many rows does Postgres check before the fifth match?',
			lesson: 'With both parts matched in SQL, either index finds the same five plans. In one index the fifth match sits farther down the list. Those extra checks make Sol’s reply late.',
			rows: inventory, visits: [...updates(100), lookup(revised, 'Sol', 100, 65, 5, tanks[0], nozzles[0])],
			target: 5, start: starting(2, 'nozzle', 5),
		} },
];
