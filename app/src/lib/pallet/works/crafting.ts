import { RecipeStore, type Assembly, type Ingredient } from '../../game/resources/recipe-store';
import { packPage } from '../../game/resources/packing-slip';
import { messageHopMs as hop } from '../../game/traffic';
import type { ModelTray } from '../../game/packet-mark';
import { fit, deck, socket, type Port } from './fitting';
import { Trial, type Goal } from './records-core';
import type { Line, OrderCard } from './types';

type Kind = 'tank' | 'nozzle' | 'engine' | 'cone' | 'rocket';
type Field = Exclude<Kind, 'rocket'>;
type Layout = Record<Field | 'prepare', boolean>;
interface Card extends OrderCard {
	sockets: readonly Port<Layout>[];
	stock: readonly Ingredient<Kind>[];
	editAt: number;
	launchAt: number;
	orders: readonly number[];
	spares?: readonly number[];
	changes: readonly [number, number][];
	goals: readonly Goal[];
}
const recipes = { engine: ['tank', 'nozzle'], rocket: ['cone', 'engine'] } as const;
const mount = socket<Layout>();
function field(pad: number, kind: Field, name: string, parent: 'engine' | 'rocket') {
	const storage = mount(
		pad,
		kind,
		name,
		'Copy into each ' + parent + ' or store a key and fetch this row when assembling.',
		['Copy', false],
		['Key', true],
	);
	return { ...storage, ingredient: { part: kind, into: parent } };
}
const sockets = [
	field(1, 'tank', 'Tank', 'engine'),
	field(1, 'nozzle', 'Nozzle', 'engine'),
	field(2, 'engine', 'Engine', 'rocket'),
	field(2, 'cone', 'Cone', 'rocket'),
];
const orders = [8, 9, 10, 11, 12, 13];
const stock: Ingredient<Kind>[] = [
	{ id: 0, kind: 'cone', revision: 1 },
	{ id: 1, kind: 'cone', revision: 2 },
	{ id: 2, kind: 'cone', revision: 1 },
	{ id: 3, kind: 'tank', revision: 1 },
	{ id: 4, kind: 'tank', revision: 2 },
	{ id: 5, kind: 'nozzle', revision: 1 },
	{ id: 6, kind: 'engine', revision: 1, inputs: [3, 5] },
	{ id: 7, kind: 'engine', revision: 1, inputs: [4, 5] },
	...orders.map((id, i) => ({
		id,
		kind: 'rocket' as const,
		revision: 1,
		inputs: [i % 3, 6 + Math.floor(i / 3)] as const,
	})),
];
const limits = (save: number, last: number): Goal[] => [
	['save', 'Save', save, true, 'ms'],
	['last', 'Last rocket', last, true, 'ms'],
	['errors', 'Wrong rockets', 0, true],
];
const rush: Card = {
	id: 'product-catalog',
	goal: 1,
	title: 'Six rockets',
	cargo: 'models',
	pads: deck(['client', 'Launch dock'], ['app', 'Node.js'], ['store', 'PostgreSQL']),
	sockets,
	controls: sockets.map((s) => ({
		kind: 'switch',
		label: s.title,
		ingredient: s.ingredient,
	})),
	stock,
	orders,
	editAt: 128,
	launchAt: 220,
	changes: [[0, 2]],
	start: [0, 1, 1, 0],
	goals: limits(60, 180),
	brief:
		'Fit tank + nozzle into an engine, then add a cone. Two rockets need a new cone. Six crews launch together after the change. Copy a part into each plan or keep its key and fetch it on demand.',
	lesson: 'Copies let each crew read one row. The cone edit also rewrote both plans containing that cone.',
};
const nozzle: Card = {
	...rush,
	goal: 2,
	title: 'One shared nozzle',
	changes: [[5, 2]],
	start: [0, 0, 0, 0],
	goals: limits(15, 240),
	brief:
		'Both engines use the same nozzle. Replace it in 15 ms. Each engine goes into three rockets. Crews can wait 240 ms for the last rocket.',
	lesson:
		'A nozzle key works even inside a copied engine. One edit reached all six rockets. Each crew paid for one extra lookup in the same database.',
};
const overhaul: Card = {
	...rush,
	goal: 3,
	title: 'Two parts at once',
	changes: [
		[3, 2],
		[5, 2],
	],
	start: [0, 1, 0, 0],
	goals: limits(36, 240),
	brief:
		'Replace the shared nozzle and the tank in three rockets. Save both in 36 ms. All six crews still launch together.',
	lesson:
		'Sharing the engine let one row hold both changes. Two parts and two engine plans changed. A single lookup per rocket fetched the whole engine.',
};
export const crafting: Line<Card> = { cards: [rush, nozzle, overhaul], run };

// The second consumer orders the intermediate product itself.
const repairSockets = [
	...sockets,
	mount(
		1,
		'prepare',
		'Press engine',
		'Press on order, or build each changed engine once before saving. A finished engine includes all its parts.',
		['On order', false],
		['On save', true],
	),
];
const repairs: Card = {
	...nozzle,
	id: 'indexes',
	goal: 1,
	title: 'Two spares',
	sockets: repairSockets,
	controls: [...rush.controls!, { kind: 'switch', label: 'Press', output: 'engine' }],
	launchAt: 360,
	spares: [6, 7],
	start: [0, 0, 0, 0, 0],
	goals: limits(30, 300),
	brief:
		'Replace one shared nozzle. Two spare engines enter the line just ahead of six rockets. Try beating the save time, then the launch time. Tap the press output to choose when to build engines.',
	lesson:
		'A nozzle key keeps the edit small. An engine key updates two more rows but saves each repair crew a lookup. Compare both clocks.',
};
const express: Card = {
	...repairs,
	goal: 2,
	title: 'Repairs first',
	changes: overhaul.changes,
	start: [0, 0, 1, 0, 0],
	goals: [...limits(100, 256), ['spares', 'Spares', 52, true, 'ms']],
	brief:
		'Replace one tank and the shared nozzle. Two spare engines must arrive within 52 ms. All six rocket crews are waiting behind them. Finished engines need rebuilding when a part changes.',
	lesson:
		'Saving the two finished engines shifted work ahead of the rush. The repair crews picked up ready engines and the launch crews needed just the cone stroke.',
};
export const repairsLab: Line<Card> = { cards: [repairs, express], run };

// The customer requests the exact tree of keys and revisions, even for identical silhouettes.
function manifest(part: Assembly<Kind>): number[] {
	return [part.id, part.revision, ...(part.parts?.flatMap(manifest) ?? [])];
}
function engineShape(product: Assembly<Kind>) {
	const [tank, nozzle] = product.parts!;
	return tank.revision + nozzle.revision - 2;
}
function shape(product: Assembly<Kind>) {
	const [cone, engine] = product.parts!;
	return { cone: cone.revision === 1 ? 1 : 0, engine: engineShape(engine) };
}

function rocketShape(product: Assembly<Kind>) {
	const { cone, engine } = shape(product);
	return cone * 3 + engine;
}

// All plans use the same lane speeds. Only the requested parts and
// customer promises vary across shifts.
const readMs = 16,
	writeMs = 7,
	strokeMs = 12;

function run(c: Card, pins: readonly number[], seed: number) {
	const { prepare, ...layout } = fit<Layout>(
		{ tank: false, nozzle: false, cone: false, engine: false, prepare: false },
		c.sockets,
		pins,
	);
	const linked = new Set<Kind>();
	for (const key of Object.keys(layout) as Field[]) if (layout[key]) linked.add(key);
	const store = new RecipeStore<Kind>(c.stock, recipes, linked, prepare ? new Set(['engine']) : undefined);
	const expected = new Map(c.stock.map((item) => [item.id, item]));
	const order = (id: number): number[] => {
		const item = expected.get(id)!;
		return [id, item.revision, ...(item.inputs?.flatMap(order) ?? [])];
	};
	const trial = new Trial(seed);
	const change = new Map(c.changes);
	const plans = c.orders.map((id) => expected.get(id)!);
	const ids = (kind: Kind) => c.stock.filter((item) => item.kind === kind).map((item) => item.id);
	const cones = ids('cone'),
		engines = ids('engine');
	const tanks = ids('tank'),
		nozzles = ids('nozzle');
	const edit = store.prepare(change);
	const changes = c.changes.map(([id]) => {
		const kind = expected.get(id)!.kind;
		if (kind === 'rocket' || kind === 'engine') throw new RangeError('Replace a basic component');
		return kind;
	});
	const affected = (id: number) =>
		plans.flatMap((plan, j) => {
			const engine = expected.get(plan.inputs![1])!;
			return plan.id === id || plan.inputs!.includes(id) || engine.inputs!.includes(id) ? [j] : [];
		});
	const engineRows = (keys: readonly number[]) =>
		keys.map((id) => {
			const [tank, nozzle] = expected.get(id)!.inputs!;
			return {
				tank: layout.tank ? tanks.indexOf(tank) : undefined,
				nozzle: layout.nozzle ? nozzles.indexOf(nozzle) : undefined,
			};
		});
	const masters = engineRows(engines);
	const recipe = {
		changes,
		engines: layout.engine ? masters : engineRows(plans.map((plan) => plan.inputs![1])),
		affected: new Set(edit.writes.flatMap(affected)).size,
		engineWrites: edit.writes.filter((id) => engines.includes(id)).length,
		productWrites: edit.writes.filter((id) => c.orders.includes(id)).length,
	};
	function snapshot() {
		const rows = plans.map((row, id) => {
			const [cone, engine] = row.inputs!;
			const value = shape(store.read(row.id).product);
			return {
				id,
				left: layout.cone ? cones.indexOf(cone) : value.cone,
				right: layout.engine ? engines.indexOf(engine) : value.engine,
			};
		});
		return {
			rows,
			left: [],
			right: [],
			linkedLeft: layout.cone,
			linkedRight: layout.engine,
			recipe: { ...recipe, reads: store.read(c.orders[0]).keys.length },
			models: rows.map(() => -1),
			inspected: [] as number[],
			description:
				'Rocket · Cone ' + (layout.cone ? 'key' : 'copy') + ' + engine ' + (layout.engine ? 'key' : 'copy'),
		} satisfies ModelTray;
	}
	/** Each actual stroke owns a CPU interval. Saved products with no
	 * remaining strokes still need the return hop from PostgreSQL. */
	function press(
		ready: number,
		key: number,
		engine: boolean,
		model: number,
		pickup: boolean,
		transfer = false,
	) {
		const start = trial.lanes.reserve(1, ready, strokeMs);
		if (start > ready) {
			trial.mark(
				ready,
				1,
				'wait',
				key,
				'Crew ' + key + ' · Press busy · ' + (start - ready) + ' ms',
				pickup ? 2 : undefined,
				start,
			).waitingFor = 'read';
		}
		const mark = trial.mark(
			start,
			1,
			'work',
			key,
			engine ? 'Tank + nozzle → engine' : 'Engine + cone → rocket',
			pickup && start === ready ? 2 : undefined,
			start + strokeMs,
		);
		// A stored engine arrives on the second carrier. A freshly pressed
		// engine stays on the anvil between the two strokes.
		mark.assembly = engine ? 'engine' : transfer ? 'rocket' : 'stored';
		mark.component = model;
		return mark;
	}
	function launch(sent: number, crews: readonly number[], spares?: readonly number[]) {
		const tray = snapshot();
		const engineOnly = expected.get(crews[0])!.kind === 'engine';
		const metric = engineOnly ? 'spares' : 'last';
		for (const [i, id] of crews.entries()) {
			const { product, keys, strokes } = store.read(id);
			const arrived = sent + 2 * hop;
			const work = keys.length * readMs;
			const begin = trial.lanes.reserve(2, arrived, work);
			const done = begin + work;
			const key = sent === 0 ? 0 : engineOnly ? c.orders.length + i + 1 : i + 1;
			const crew = (engineOnly ? 'Repair ' : 'Crew ') + (i + 1);
			trial.mark(sent + hop, 1, 'read', key, (engineOnly ? 'Spare ' : 'Rocket ') + (i + 1), 0, arrived);
			if (begin > arrived) {
				const wait = trial.mark(
					arrived,
					2,
					'wait',
					key,
					crew + ' · PostgreSQL busy · ' + (begin - arrived) + ' ms',
					1,
					begin,
				);
				wait.waitingFor = 'read';
				if (i === crews.length - 1) {
					wait.diagnosis = { pad: 2, summary: crew + ' waited ' + (begin - arrived) + ' ms' };
					trial.sample(metric, wait);
				}
			}
			const lookup = keys.map((k) => expected.get(k)!.kind).join(' + ');
			trial.mark(
				begin,
				2,
				'read',
				key,
				lookup + ' · ' + work + ' ms',
				begin === arrived ? 1 : undefined,
				done,
			);
			const model = engineOnly ? engineShape(product) : rocketShape(product);
			let ready = done + hop;
			if (!strokes.length) trial.mark(ready, 1, 'reply', key, 'Collect saved engine', 2, ready);
			for (const [j, stroke] of strokes.entries()) {
				const step = press(ready, key, stroke.kind === 'engine', model, j === 0, j > 0);
				if (j + 1 < strokes.length) step.holdAssembly = true;
				if (engineOnly && i === crews.length - 1) trial.sample(metric, step);
				ready = step.until!;
			}
			const delivered = ready + hop;
			const elapsed = delivered - sent;
			const reply = trial.mark(
				delivered,
				0,
				'reply',
				key,
				crew +
					' · ' +
					lookup +
					' · ' +
					keys.length +
					(keys.length === 1 ? ' row' : ' rows') +
					' · ' +
					elapsed +
					' ms',
				1,
			);
			reply.diagnosis = {
				pad: 2,
				summary: keys.length + (engineOnly ? ' rows per spare · ' : ' rows per rocket · ') + work + ' ms',
			};
			reply.slip = packPage(order(id), manifest(product), () => 'primary', elapsed, Infinity);
			tray.models[i] = model;
			reply.models = {
				...tray,
				recipe: {
					...recipe,
					reads: keys.length,
					engines: engineOnly ? masters : recipe.engines,
					focus: engineOnly ? engines.indexOf(id) : layout.engine ? tray.rows[i].right : i,
				},
				engineOnly,
				spares,
				models: [...tray.models],
				inspected: [i],
			};
			if (!reply.slip.complete) trial.count('errors');
			if (sent > 0) trial.max(metric, elapsed);
			if (i === crews.length - 1 && sent > 0) trial.sample(metric, reply);
		}
		return tray.models.slice(0, crews.length);
	}

	trial.at(0, () => launch(0, [c.orders[0]]));
	trial.at(c.editAt, () => {
		const before = snapshot();
		let ready = trial.now;
		let firstStep;
		if (edit.reads.length) {
			const work = edit.reads.length * readMs;
			const load = trial.lanes.reserve(2, ready + hop, work);
			const fetch = trial.mark(
				load,
				2,
				'read',
				0,
				'Refresh · ' + edit.reads.length + ' rows · ' + work + ' ms',
				1,
				load + work,
			);
			fetch.models = { ...before, edit: 'refresh' };
			firstStep = fetch;
			ready = load + work + hop;
			for (const [i, part] of edit.refresh.entries()) {
				const stroke = press(ready, 0, true, engineShape(part), i === 0);
				stroke.models = { ...before, inspected: affected(part.id), edit: 'refresh' };
				ready = stroke.until!;
			}
		}
		const begin = trial.lanes.reserve(2, ready + hop, edit.writes.length * writeMs);
		const done = begin + edit.writes.length * writeMs;
		const save = done + hop - trial.now;
		for (const [i, id] of edit.writes.entries()) {
			const at = begin + writeMs * i;
			const row = expected.get(id)!;

			const write = trial.mark(
				at,
				2,
				'write',
				id,
				i +
					1 +
					'/' +
					edit.writes.length +
					' · ' +
					(change.has(id) ? 'Update ' : 'Rewrite ') +
					row.kind +
					' · ' +
					writeMs +
					' ms',
				i === 0 ? 1 : undefined,
				at + writeMs,
			);
			write.models = { ...before, inspected: affected(id), edit: change.has(id) ? 'master' : 'copy' };
			if (!firstStep) firstStep = write;
		}
		if (firstStep) {
			firstStep.diagnosis = {
				pad: 2,
				summary: edit.reads.length
					? ready - trial.now + ' ms prep + ' + (save - ready + trial.now) + ' ms save'
					: edit.writes.length + ' writes × ' + writeMs + ' ms + ' + 2 * hop + ' ms',
			};
			trial.sample('save', firstStep);
		}
		trial.at(done, () => {
			edit.commit();
			for (const [id, revision] of change) expected.set(id, { ...expected.get(id)!, revision });
			const confirmation = trial.mark(
				done + hop,
				1,
				'work',
				0,
				edit.writes.length + (edit.writes.length === 1 ? ' row saved' : ' rows saved') + ' · ' + save + ' ms',
				2,
			);
			confirmation.models = { ...snapshot(), edit: 'commit' };
			trial.count('save', save);
		});
	});
	trial.at(c.launchAt, () => {
		const spares = c.spares?.length ? launch(trial.now, c.spares) : undefined;
		launch(trial.now, c.orders, spares);
	});
	return trial.finish(c.goals, 0);
}
