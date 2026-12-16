import { RecipeStore, type Assembly, type Ingredient } from '../../game/resources/recipe-store';
import { packPage } from '../../game/resources/packing-slip';
import { messageHopMs as hop } from '../../game/traffic';
import type { ModelTray } from '../../game/packet-mark';
import { fit, deck, socket, type Port } from './fitting';
import { Trial, type Goal } from './records-core';
import type { Line, OrderCard } from './types';

type Kind = 'tank' | 'nozzle' | 'engine' | 'cone' | 'rocket';
type Layout = Record<Exclude<Kind, 'rocket'>, boolean>;
interface Card extends OrderCard {
	sockets: readonly Port<Layout>[];
	stock: readonly Ingredient<Kind>[];
	editAt: number;
	launchAt: number;
	orders: readonly number[];
	changes: readonly [number, number][];
	goals: readonly Goal[];
}
const recipes = { engine: ['tank', 'nozzle'], rocket: ['cone', 'engine'] } as const;
const mount = socket<Layout>();
function field(pad: number, kind: keyof Layout, name: string, parent: 'engine' | 'rocket') {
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

// The customer requests the exact tree of keys and revisions, even for identical silhouettes.
function manifest(part: Assembly<Kind>): number[] {
	return [part.id, part.revision, ...(part.parts?.flatMap(manifest) ?? [])];
}
function shape(product: Assembly<Kind>) {
	const [cone, engine] = product.parts!;
	const [tank, nozzle] = engine.parts!;
	return { cone: cone.revision === 1 ? 1 : 0, engine: tank.revision + nozzle.revision - 2 };
}

// The three plans use the same lane speeds. Only the requested parts and
// customer promises vary across shifts.
const readMs = 16,
	writeMs = 7,
	strokeMs = 12;

function run(c: Card, pins: readonly number[], seed: number) {
	const layout = fit<Layout>({ tank: false, nozzle: false, cone: false, engine: false }, c.sockets, pins);
	const linked = new Set<Kind>();
	for (const key of Object.keys(layout) as (keyof Layout)[]) if (layout[key]) linked.add(key);
	const store = new RecipeStore<Kind>(c.stock, recipes, linked);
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
	const recipe = {
		changes,
		engines: (layout.engine ? engines : plans.map((plan) => plan.inputs![1])).map((id) => {
			const [tank, nozzle] = expected.get(id)!.inputs!;
			return {
				tank: layout.tank ? tanks.indexOf(tank) : undefined,
				nozzle: layout.nozzle ? nozzles.indexOf(nozzle) : undefined,
			};
		}),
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
	function launch(sent: number, crews: readonly number[]) {
		const tray = snapshot();
		for (const [i, id] of crews.entries()) {
			const { product, keys, strokes } = store.read(id);
			const arrived = sent + 2 * hop;
			const work = keys.length * readMs;
			const begin = trial.lanes.reserve(2, arrived, work);
			const done = begin + work;
			const key = sent === 0 ? 0 : i + 1;
			trial.mark(sent + hop, 1, 'read', key, 'Rocket ' + (i + 1), 0, arrived);
			if (begin > arrived) {
				const wait = trial.mark(
					arrived,
					2,
					'wait',
					key,
					'Crew ' + key + ' · PostgreSQL busy · ' + (begin - arrived) + ' ms',
					1,
					begin,
				);
				wait.waitingFor = 'read';
				if (i === crews.length - 1) {
					wait.diagnosis = { pad: 2, summary: 'Crew ' + key + ' waited ' + (begin - arrived) + ' ms' };
					trial.sample('last', wait);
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
			const { cone, engine } = shape(product);
			const model = cone * 3 + engine;
			let ready = done + hop;
			for (const [j, stroke] of strokes.entries()) {
				const start = trial.lanes.reserve(1, ready, strokeMs);
				if (start > ready)
					trial.mark(ready, 1, 'wait', key, 'Press busy', j === 0 ? 2 : undefined, start).waitingFor = 'read';
				const mark = trial.mark(
					start,
					1,
					'work',
					key,
					stroke.kind === 'engine' ? 'Tank + nozzle → engine' : 'Engine + cone → rocket',
					j === 0 && start === ready ? 2 : undefined,
					start + strokeMs,
				);
				mark.assembly = stroke.kind === 'engine' ? 'engine' : 'rocket';
				mark.component = model;
				ready = start + strokeMs;
			}
			const delivered = ready + hop;
			const elapsed = delivered - sent;
			const reply = trial.mark(
				delivered,
				0,
				'reply',
				key,
				'Crew ' +
					(i + 1) +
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
			reply.diagnosis = { pad: 2, summary: keys.length + ' rows per rocket · ' + work + ' ms' };
			reply.slip = packPage(order(id), manifest(product), () => 'primary', elapsed, Infinity);
			tray.models[i] = model;
			reply.models = {
				...tray,
				recipe: { ...recipe, reads: keys.length, focus: layout.engine ? tray.rows[i].right : i },
				models: [...tray.models],
				inspected: [i],
			};
			if (!reply.slip.complete) trial.count('errors');
			if (sent > 0) trial.max('last', elapsed);
			if (i === crews.length - 1 && sent > 0) trial.sample('last', reply);
		}
	}

	trial.at(0, () => launch(0, [c.orders[0]]));
	trial.at(c.editAt, () => {
		const before = snapshot();
		const begin = trial.lanes.reserve(2, trial.now + hop, edit.writes.length * writeMs);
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
			write.diagnosis = {
				pad: 2,
				summary: edit.writes.length + ' writes × ' + writeMs + ' ms + ' + 2 * hop + ' ms',
			};
			trial.sample('save', write);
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
	trial.at(c.launchAt, () => launch(trial.now, c.orders));
	return trial.finish(c.goals, 0);
}
