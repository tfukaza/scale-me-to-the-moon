import { RecipeStore, type Assembly, type Ingredient } from '../../game/resources/recipe-store';
import { RecipeDock } from './recipe-dock';
import { engineRecipes } from './engine-recipe';
import { messageHopMs as hop } from '../../game/traffic';
import type { ModelTray } from '../../game/packet-mark';
import { fit, deck, socket, type Port } from './fitting';
import { Trial, type Goal } from './records-core';
import type { Application, Line, Mark, OrderCard } from './types';

export type Kind = 'tank' | 'nozzle' | 'engine' | 'cone' | 'rocket';
type Field = Exclude<Kind, 'rocket'>;
export type Layout = Record<Field | 'prepare', boolean>;
export interface Card extends OrderCard {
	sockets: readonly Port<Layout>[];
	stock: readonly Ingredient<Kind>[];
	editAt: number;
	launchAt: number;
	orders: readonly number[];
	spares?: readonly number[];
	changes: readonly [number, number][];
	/** Revisions printed on the rush orders, independent of stock at pickup. */
	required?: readonly [number, number][];
	goals: readonly Goal[];
}
export const recipes = { engine: ['tank', 'nozzle'], rocket: ['cone', 'engine'] } as const;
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
	pads: deck(['client', 'Launch dock'], ['app', 'Server platform', 'nodejs'], ['store', 'PostgreSQL', 'postgresql']),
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

// Publishing the correction and serving the rush share a database lane.
// Only the orders after warmup carry the new spec. A spare counts too.
const deliveryLimits = (spares: number, last: number): Goal[] => [
	['errors', 'Stale orders', 0, true],
	['spares', 'Spares', spares, true, 'ms'],
	['last', 'Last rocket', last, true, 'ms'],
];
const tankChange: Card = {
	...repairs,
	id: 'shared-machine',
	title: 'New tanks only',
	changes: [[3, 2]],
	required: [[3, 2]],
	launchAt: 134,
	start: [0, 1, 0, 0, 1],
	goals: deliveryLimits(74, 280),
	brief:
		'One engine needs a new tank. Crews order two spares and six rockets just 6 ms after the edit starts. Every order needs the new plan. A red clamp marks an old part.',
	lesson:
		'The write reached PostgreSQL first. The rush waited for the new tank, then the press built each engine on demand. Preparing the engine before saving let the orders overtake the write.',
};
const lateRush: Card = {
	...tankChange,
	goal: 2,
	title: 'The launch window',
	changes: overhaul.changes,
	required: [[3, 2], [5, 2]],
	launchAt: 230,
	start: [0, 0, 1, 0, 0],
	goals: deliveryLimits(84, 204),
	brief:
		'Now both engines need the new nozzle, and one needs the new tank. Two spares and six rockets leave the order desk 102 ms into the edit. Every part must be current. Finish the rush in 204 ms.',
	lesson:
		'The press finished both engines before the rush. The first read queued behind the rewrites. It saw the new parts when PostgreSQL began reading, even though the order left before the save finished.',
};
export const rushLab: Line<Card> = { cards: [tankChange, lateRush], run };

function engineRecipe(product: Assembly<Kind>) {
	const [tank, nozzle] = product.parts!;
	const index = engineRecipes.findIndex((r) => r.tank === tank.revision && r.nozzle === nozzle.revision);
	if (index < 0) throw new RangeError('Unknown engine recipe');
	return index;
}
function engineShape(product: Assembly<Kind>) {
	return engineRecipes[engineRecipe(product)].housing;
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

function run(c: Application<Card>, pins: readonly number[], seed: number) {
	const { prepare, ...layout } = fit<Layout>(
		{ tank: false, nozzle: false, cone: false, engine: false, prepare: false },
		c.sockets,
		pins,
	);
	const linked = new Set<Kind>();
	for (const key of Object.keys(layout) as Field[]) if (layout[key]) linked.add(key);
	const store = new RecipeStore<Kind>(c.stock, recipes, linked, prepare ? new Set(['engine']) : undefined);
	const expected = new Map(c.stock.map((item) => [item.id, item]));
	const required = new Map(c.required);
	const needsChange = (item: Assembly<Kind>): boolean =>
		required.has(item.id) || !!item.parts?.some(needsChange);
	const order = (id: number, probe: boolean): Assembly<Kind> => {
		const item = expected.get(id)!;
		const pair = item.inputs;
		const revision = probe ? undefined : required.get(id);
		if (pair) return { ...item, parts: [order(pair[0], probe), order(pair[1], probe)] };
		return revision === undefined ? item : { ...item, revision };
	};
	const trial = new Trial(seed);
	const change = new Map(c.changes);
	const plans = c.orders.map((id) => expected.get(id)!);
	const ids = (kind: Kind) => c.stock.filter((item) => item.kind === kind).map((item) => item.id);
	const cones = ids('cone'),
		engines = ids('engine');
	const tanks = ids('tank'),
		nozzles = ids('nozzle');
	// Edits only replace revisions. The physical lookup plan (including a
	// completed subassembly) stays fixed, but its values may change in line.
	const workById = new Map(
		[...c.orders, ...(c.spares ?? [])].map((id) => [id, store.read(id).keys.length * readMs]),
	);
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
	const affectedPlans = new Set(edit.writes.flatMap(affected));
	// Follow one affected plan through the edit, even if the component is
	// stored by key and a different rocket is the next to leave the dock.
	const example = affectedPlans.values().next().value ?? 0;
	const recipe = {
		changes,
		rebuilds: edit.refresh.length,
		affected: affectedPlans.size,
		engineWrites: edit.writes.filter((id) => engines.includes(id)).length,
		productWrites: edit.writes.filter((id) => c.orders.includes(id)).length,
	};
	function snapshot() {
		let editModel: number | undefined;
		const masters = engines.map((id) => {
			const [tank, nozzle] = store.read(id).product.parts!;
			return {
				tank: layout.tank ? tanks.indexOf(tank.id) : undefined,
				nozzle: layout.nozzle ? nozzles.indexOf(nozzle.id) : undefined,
				tankRevision: tank.revision,
				nozzleRevision: nozzle.revision,
			};
		});
		const contents = layout.engine ? masters : plans.map((plan) => masters[engines.indexOf(plan.inputs![1])]);
		const rows = plans.map((row, id) => {
			const [cone, engine] = row.inputs!;
			const product = store.read(row.id).product;
			if (id === example) editModel = rocketShape(product);
			const value = shape(product);
			return {
				id,
				left: layout.cone ? cones.indexOf(cone) : value.cone,
				right: layout.engine ? engines.indexOf(engine) : value.engine,
			};
		});
		const tray = {
			rows,
			left: [],
			right: [],
			linkedLeft: layout.cone,
			linkedRight: layout.engine,
			recipe: { ...recipe, engines: contents, editModel, reads: store.read(c.orders[0]).keys.length },
			models: rows.map(() => -1),
			inspected: [] as number[],
			description:
				'Rocket · Cone ' + (layout.cone ? 'key' : 'copy') + ' + engine ' + (layout.engine ? 'key' : 'copy'),
		} satisfies ModelTray;
		return { tray, masters };
	}
	/** Each actual stroke owns a CPU interval. Saved products with no
	 * remaining strokes still need the return hop from PostgreSQL. */
	function press(
		ready: number,
		key: number,
		actor: string,
		engine: boolean,
		component: number,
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
				actor + ' · Press busy · ' + (start - ready) + ' ms',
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
		mark.component = component;
		return mark;
	}
	// Keep one immutable view per committed inventory for in-flight replies.
	let inventory = snapshot();
	let preflight: number | undefined;
	let firstRead: number | undefined;
	let queued: number | undefined;
	let writeStart: number | undefined;
	let committed: number | undefined;
	function launch(sent: number, crews: readonly number[], spares?: RecipeDock, probe = false) {
		const engineOnly = expected.get(crews[0])!.kind === 'engine';
		const metric = engineOnly ? 'spares' : 'last';
		const dock = new RecipeDock(c.orders.length);
		const arrived = sent + 2 * hop;
		for (const [i, id] of crews.entries()) {
			const key = probe ? 0 : engineOnly ? c.orders.length + i + 1 : i + 1;
			// The warmup and refresh share key 0, and spare keys follow all
			// the rocket keys. Keep the caller's identity through each wait.
			const crew = probe ? 'Warmup' : (engineOnly ? 'Repair ' : 'Crew ') + (i + 1);
			const last = !probe && i === crews.length - 1;
			const orderLabel = (engineOnly ? 'Spare ' : 'Rocket ') + (i + 1);
			trial.mark(sent + hop, 1, 'read', key, probe ? crew + ' · ' + orderLabel : orderLabel, 0, arrived);
			const work = workById.get(id)!;
			trial.service(2, arrived, work, (begin, done) => {
				if (!probe) firstRead ??= begin;
				const { tray, masters } = inventory;
				const requested = order(id, probe);
				const { product, keys, strokes } = store.read(id);
				const lookup = keys.map((k) => expected.get(k)!.kind).join(' + ');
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
					if (last) {
						wait.diagnosis = { pad: 2, summary: crew + ' waited ' + (begin - arrived) + ' ms' };
						trial.sample(metric, wait);
					}
				}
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
				trial.at(
					done + hop,
					() => {
						let ready = trial.now;
						if (!strokes.length) trial.mark(ready, 1, 'reply', key, 'Collect saved engine', 2, ready);
						for (const [j, stroke] of strokes.entries()) {
							const motor = stroke.kind === 'engine';
							const component = motor ? engineRecipe(engineOnly ? product : product.parts![1]) : model;
							const step = press(ready, key, crew, motor, component, j === 0, j > 0);
							if (j + 1 < strokes.length) step.holdAssembly = true;
							if (engineOnly && last) trial.sample(metric, step);
							ready = step.until!;
						}
						trial.at(ready + hop, deliver);
					},
					'sample',
				);

				function deliver() {
					const elapsed = trial.now - sent;
					const count = keys.length + (keys.length === 1 ? ' row' : ' rows');
					const reply = trial.mark(
						trial.now,
						0,
						'reply',
						key,
						crew + ' · ' + lookup + ' · ' + count + ' · ' + elapsed + ' ms',
						1,
					);
					reply.roundTripMs = elapsed;
					const result = dock.receive(i, requested, product, model);
					const rejectedSpares = spares?.rejections();
					const withdrawal = engineOnly ? preflight : undefined;
					preflight = probe && c.spares?.length ? model : undefined;
					const unchanged = !!c.required && !probe && !needsChange(requested);
					reply.diagnosis = {
						pad: 2,
						summary: result.issue
							? crew + ' · ' + result.issue
							: unchanged ? crew + ' · Unchanged'
								: keys.length + (engineOnly ? ' rows per spare · ' : ' rows per rocket · ') + work + ' ms',
					};
					reply.slip = result.slip;
					reply.models = {
						...tray,
						recipe: {
							...tray.recipe,
							...(result.rejected && { rejected: result.rejected }),
							...(rejectedSpares && { rejectedSpares }),
							...(unchanged && { unchanged }),
							...(withdrawal !== undefined && { withdrawal }),
							reads: keys.length,
							engines: engineOnly ? masters : tray.recipe.engines,
							focus: engineOnly ? engines.indexOf(id) : layout.engine ? tray.rows[i].right : i,
						},
						engineOnly,
						spares: spares?.models.slice(0, c.spares?.length),
						models: result.models,
						inspected: [i],
					};
					if (!reply.slip.complete) {
						trial.count('errors');
						trial.sample('errors', reply);
					}
					if (!probe) trial.max(metric, elapsed);
					if (last) trial.sample(metric, reply);
				}
			});
		}
		return dock;
	}

	trial.at(0, () => launch(0, [c.orders[0]], undefined, true));
	trial.at(c.editAt, () => {
		if (!change.size) return;
		const before = inventory.tray;
		let firstStep: Mark | undefined;
		function wait(arrival: number, begin: number, operation: 'read' | 'write') {
			if (begin === arrival) return;
			const delay = begin - arrival;
			const actor = operation === 'write' ? 'Save' : edit.writes.length ? 'Refresh' : 'Check';
			const mark = trial.mark(arrival, 2, 'wait', 0, actor + ' · PostgreSQL busy · ' + delay + ' ms', 1, begin);
			mark.waitingFor = operation;
			mark.diagnosis = { pad: 2, summary: actor + ' waited ' + delay + ' ms' };
			trial.sample('save', mark);
		}

		// An idempotent retry still needs a version check on the same disk as the orders.
		if (!edit.writes.length) {
			const arrival = trial.now + hop;
			const work = change.size * readMs;
			return trial.service(2, arrival, work, (begin, done) => {
				wait(arrival, begin, 'read');
				const check = trial.mark(
					begin, 2, 'read', 0, 'Check stored revision · ' + work + ' ms',
					begin === arrival ? 1 : undefined, done,
				);
				check.models = before;
				check.diagnosis = { pad: 2, summary: work + ' ms check + ' + 2 * hop + ' ms travel' };
				trial.sample('save', check);
				const save = done + hop - c.editAt;
				const reply = trial.mark(done + hop, 1, 'work', 0, 'Already current · ' + save + ' ms', 2);
				reply.models = before;
				trial.count('save', save);
			});
		}

		function saveBatch(ready: number) {
			const arrival = ready + hop;
			trial.service(2, arrival, edit.writes.length * writeMs, (begin, done) => {
				writeStart = begin;
				if (arrival < begin) queued = arrival;
				wait(arrival, begin, 'write');
				const save = done + hop - c.editAt;
				for (const [i, id] of edit.writes.entries()) {
					const at = begin + writeMs * i;
					const row = expected.get(id)!;
					const label = i + 1 + '/' + edit.writes.length + (change.has(id) ? ' · Update ' : ' · Rewrite ');
					const write = trial.mark(
						at,
						2,
						'write',
						id,
						label + row.kind + ' · ' + writeMs + ' ms',
						i === 0 && begin === arrival ? 1 : undefined,
						at + writeMs,
					);
					write.models = { ...before, inspected: affected(id), edit: change.has(id) ? 'master' : 'copy' };
					firstStep ??= write;
				}
				if (firstStep) {
					const prep = ready - c.editAt;
					firstStep.diagnosis = {
						pad: 2,
						summary: prep
							? prep + ' ms prep + ' + (save - prep) + ' ms save'
							: edit.writes.length + ' writes × ' + writeMs + ' ms + ' + 2 * hop + ' ms',
					};
					trial.sample('save', firstStep);
				}
				trial.at(
					done,
					() => {
						edit.commit();
						committed = trial.now;
						for (const [id, revision] of change) expected.set(id, { ...expected.get(id)!, revision });
						inventory = snapshot();
						const confirmation = trial.mark(
							done + hop,
							1,
							'work',
							0,
							edit.writes.length +
								(edit.writes.length === 1 ? ' row saved' : ' rows saved') +
								' · ' +
								save +
								' ms',
							2,
						);
						confirmation.models = { ...inventory.tray, edit: 'commit' };
						trial.count('save', save);
					},
					'delivery',
				);
			});
		}

		if (!edit.reads.length) return saveBatch(trial.now);
		const work = edit.reads.length * readMs;
		const arrival = trial.now + hop;
		trial.service(2, arrival, work, (load, done) => {
			wait(arrival, load, 'read');
			const fetch = trial.mark(
				load,
				2,
				'read',
				0,
				'Refresh · ' + edit.reads.length + ' rows · ' + work + ' ms',
				load === arrival ? 1 : undefined,
				done,
			);
			fetch.models = { ...before, edit: 'refresh' };
			firstStep = fetch;
			trial.at(
				done + hop,
				() => {
					let ready = trial.now;
					for (const [i, part] of edit.refresh.entries()) {
						const stroke = press(ready, 0, 'Refresh', true, engineRecipe(part), i === 0);
						stroke.models = { ...before, inspected: affected(part.id), edit: 'refresh' };
						ready = stroke.until!;
					}
					saveBatch(ready);
				},
				'sample',
			);
		});
	});
	trial.at(c.launchAt, () => {
		const spares = c.spares?.length ? launch(trial.now, c.spares) : undefined;
		launch(trial.now, c.orders, spares);
	});
	const receipt = trial.finish(c.goals, 0);
	if (c.required && firstRead !== undefined && writeStart !== undefined && committed !== undefined) {
		receipt.revision = {
			sent: c.launchAt, delay: c.launchAt - c.editAt, read: firstRead, write: writeStart, queued, committed,
		};
	}
	return receipt;
}
