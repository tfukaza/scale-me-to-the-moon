import {
	ComponentCatalog,
	type Layout,
	type Components,
	type Link,
	type ComponentChange,
	type Side,
} from '../../game/resources/component-catalog';
import { messageHopMs as hop } from '../../game/traffic';
import { packPage } from '../../game/resources/packing-slip';
import type { ModelTray } from '../../game/packet-mark';
import { fit, socket, deck, type Port } from './fitting';
import type { Application, OrderCard, Line } from './types';
import { Trial, type Goal } from './records-core';

interface Card extends OrderCard {
	sockets: readonly Port<Layout>[];
	initial: Components;
	recipes: readonly Link[];
	filter: Side;
	value: number;
	change: ComponentChange;
	editLabel: string;
	after: number;
	burst: number;
	goals: readonly Goal[];
}
const mount = socket<Layout>();
const choose = (field: Side, name: string) =>
	mount(
		1,
		field,
		name,
		'Embed keeps the part in each blueprint. A link keeps a tag and joins the parts table during assembly.',
		['Embed', 'copy'],
		['Link', 'reference'],
	);
const sockets = [
	choose('left', 'Cone'),
	choose('right', 'Engine'),
	mount(
		2,
		'index',
		'Index',
		'Jump to matching rows. Indexing copied values adds work when they change. A linked part keeps its key.',
		['Scan', 'none'],
		['Cone index', 'left'],
		['Engine index', 'right'],
	),
];
const deadline = 96;
const orange: Card = {
	id: 'rocket-kits',
	goal: 4,
	title: 'The orange order',
	cargo: 'models',
	pads: deck(['client', 'Launch dock'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql'], ['store', 'Parts table']),
	sockets,
	start: [0, 0, 0],
	brief:
		'Ship every model with an orange cone. Cone Y turns orange. Save the change in 16 ms and serve four crews within 96 ms each.',
	lesson:
		'A link lets one edit change every matching model. Index the cone key to skip unrelated rows. Keeping engines in the blueprint avoids another join.',
	initial: { left: [0, 1, 1], right: [0, 1, 2] },
	recipes: [
		{ left: 0, right: 0 },
		{ left: 0, right: 1 },
		{ left: 1, right: 2 },
		{ left: 1, right: 0 },
		{ left: 2, right: 1 },
		{ left: 2, right: 2 },
	],
	filter: 'left',
	value: 0,
	change: { field: 'left', id: 1, value: 0 },
	editLabel: 'Cone Y turns orange',
	after: 210,
	burst: 4,
	goals: [
		['errors', 'Wrong orders', 0, true],
		['edit', 'Save change', 16, true, 'ms'],
		['slow', 'Last reply', deadline, true, 'ms'],
	],
};
const recall: Card = {
	...orange,
	title: 'Engine recall',
	start: [1, 0, 1],
	brief:
		'Ship every violet twin-engine model. Green singles are replaced with violet twins. Keep the same 16 ms save and 96 ms reply limits.',
	lesson: 'The hot field changed. Link the engine and index its stable key. The cones can stay embedded.',
	filter: 'right',
	value: 1,
	change: { field: 'right', id: 0, value: 1 },
	editLabel: 'Green singles become violet twins',
};
export const blueprints: Line<Card> = { cards: [orange], extra: new Map([[orange, recall]]), run };
function run(c: Application<Card>, pins: readonly number[], seed: number) {
	const layout = fit<Layout>({ left: 'copy', right: 'copy', index: 'none' }, c.sockets, pins);
	const catalog = new ComponentCatalog(layout, c.recipes, c.initial);
	const trial = new Trial(seed);
	const groundTruth = { left: [...c.initial.left], right: [...c.initial.right] };
	const type = (cone: number, engine: number) => 3 * cone + engine;
	const token = (row: number, model: number) => row * 6 + model;
	function search(sent: number, crew: number) {
		// The customer's order is calculated independently of the storage plan.
		const requested = c.recipes.flatMap((r, i) =>
			groundTruth[c.filter][r[c.filter]] === c.value
				? [token(i, type(groundTruth.left[r.left], groundTruth.right[r.right]))]
				: [],
		);
		trial.mark(sent + hop, 1, 'read', crew, 'Crew ' + (crew + 1) + ' requests ' + requested.length + ' models', 0);
		const result = catalog.find(c.filter, c.value);
		const work = 2 + 2 * (result.examined + result.joinedRows);
		const arrive = sent + 2 * hop;
		const begin = trial.lanes.reserve(2, arrive, work);
		const done = begin + work;
		if (begin > arrive)
			trial.mark(arrive, 2, 'wait', crew, 'Wait ' + (begin - arrive) + ' ms for PostgreSQL', 1, begin).waitingFor =
				'read';
		const label =
			(result.indexed ? 'Index' : 'Scan') +
			' · ' +
			result.examined +
			' blueprints · ' +
			result.joinedRows +
			' part rows';
		trial.mark(begin, 2, 'read', crew, label + ' · ' + work + ' ms', 1, done);

		const models = c.recipes.map(() => -1);
		const actual = result.rows.map((row) => {
			models[row.id] = type(row.left, row.right);
			return token(row.id, models[row.id]);
		});
		const snap = catalog.snapshot();
		const linkedLeft = layout.left === 'reference',
			linkedRight = layout.right === 'reference';
		const tray: ModelTray = {
			...snap,
			models,
			linkedLeft,
			linkedRight,
			inspected: result.inspected,
			description:
				(sent === 0 ? 'Before' : 'After') +
				' edit · Model S at left · Cone X ' +
				(linkedLeft ? 'linked' : 'embedded') +
				' · Engine B ' +
				(linkedRight ? 'linked' : 'embedded') +
				' · ' +
				result.examined +
				'/6 checked',
		};
		if (result.joinedRows)
			trial.mark(begin + hop, 3, 'read', crew, 'Join ' + result.joinedRows + ' part rows', 2, done).models = tray;
		const arrived = done + hop;
		const assembly = trial.lanes.reserve(1, arrived, 12);
		if (assembly > arrived) trial.mark(arrived, 1, 'wait', crew, 'Waiting for assembly', 2, assembly);
		const until = assembly + 12;
		const app = trial.mark(
			assembly,
			1,
			'work',
			crew,
			'Assemble ' + actual.length + ' models',
			assembly > arrived ? undefined : 2,
			until,
		);
		app.component = models[result.rows[crew % result.rows.length]?.id] ?? 0;
		app.models = tray;
		const delivered = until + hop,
			elapsed = delivered - sent;
		const slip = packPage(
			requested,
			actual,
			() => (linkedLeft || linkedRight ? 'primary' : 'secondary'),
			elapsed,
			deadline,
		);
		const reply = trial.mark(
			delivered,
			0,
			'reply',
			crew,
			(sent === 0 ? 'Before' : 'After') +
				' edit · Crew ' +
				(crew + 1) +
				' · ' +
				elapsed +
				' ms · ' +
				slip.matched +
				' models · ' +
				label,
			1,
		);
		reply.models = tray;
		reply.slip = slip;
		if (!slip.complete) trial.count('errors');
		trial.max('slow', elapsed);
		return tray;
	}

	const before = search(0, 0);
	const edit = c.change,
		start = 120;
	const { copies, writes, indexUpdates } = catalog.edits(edit);
	const linked = c.recipes.flatMap((row, i) => (row[edit.field] === edit.id ? [i] : []));
	const socket = edit.id * 2 + Number(edit.field === 'right');
	const component = edit.field === 'left' ? 'cone' : 'engine';
	const stamp = edit.id === 0 ? 'one pip' : edit.id + 1 + ' pips';
	const rows = linked.map((id) => id + 1).join(' and ');
	const changed = start + hop + 7;
	const write = trial.mark(
		start + hop,
		3,
		'write',
		edit.id,
		c.editLabel + ' · ' + stamp + ' · Rows ' + rows + ' · 7 ms',
		1,
		changed,
	);
	write.models = { ...before, inspected: linked, edit: 'master', socket };
	let finish = changed;
	// Stage each dependent value in a private copy. Queries see the complete edit at commit.
	const pending = { ...before, [edit.field]: before[edit.field].map((v, i) => (i === edit.id ? edit.value : v)) };
	let staged = before.rows;
	for (const [i, id] of copies.entries()) {
		if (i === 0) finish += hop;
		const begin = finish;
		finish += 7;
		staged = staged.map((row) => (row.id === id ? { ...row, [edit.field]: edit.value } : row));
		const copy = trial.mark(
			begin,
			2,
			'write',
			id,
			'Row ' + (id + 1) + ' · Replace embedded ' + component + ' · 7 ms',
			i === 0 ? 3 : undefined,
			finish,
		);
		copy.models = { ...pending, rows: staged, inspected: [id], edit: 'copy' };
		if (indexUpdates) {
			const index = trial.mark(
				finish,
				2,
				'copy',
				id,
				'Row ' + (id + 1) + ' · Update ' + component + ' index · 9 ms',
				undefined,
				finish + 9,
			);
			index.models = { ...copy.models, edit: 'index' };
			finish += 9;
		}
	}
	const acknowledged = finish + hop;
	const summary =
		writes +
		' row ' +
		(writes === 1 ? 'write' : 'writes') +
		' · ' +
		indexUpdates +
		' index updates · ' +
		(copies.length ? 3 : 2) +
		' hops · ' +
		(acknowledged - start) +
		' ms';
	trial.at(finish, () => {
		catalog.commit(edit);
		groundTruth[edit.field][edit.id] = edit.value;
		const committed = { ...before, ...catalog.snapshot(), inspected: linked, edit: 'commit' as const };
		trial.mark(finish, 3, 'work', edit.id, c.editLabel + ' saved').models = committed;
		trial.mark(acknowledged, 1, 'work', edit.id, summary, copies.length ? 2 : 3).models = committed;
	});
	trial.count('edit', acknowledged - start);
	trial.at(c.after, () => {
		for (let i = 0; i < c.burst; i++) search(c.after, i);
	});
	const receipt = trial.finish(c.goals, c.after + 160);
	for (const [i, [metric]] of c.goals.entries()) {
		if (metric === 'edit') receipt.checks[i].focus = receipt.marks.indexOf(write);
		if (metric === 'slow') receipt.checks[i].focus = receipt.marks.findLastIndex((m) => !!m.slip);
	}
	return receipt;
}
