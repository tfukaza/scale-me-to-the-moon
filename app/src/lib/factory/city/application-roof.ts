import { defaultRoof, lookupGrid, roofWidth } from '../../game/resources/node-program';
import {
	exitFor, intakeIndex, isSplitter, routeStep, moduleDuration, nextModule, opposite, returnDuration, splitPaths,
	returnTile, tileOwners, type Block, type CallRefusal, type Direction, type Grid, type Stop, type Trace, type Step,
} from '../../game/resources/module-grid';
import { appRoute, canonicalEndpoint, publicOperations, type AppRoute } from './app-program';
import type { Role, Unit } from './network';
import type { CityState } from './state';
import { servesPosts, type Copy, type Operation, type Request } from './operations';
import type { RowBinding } from '../../game/resources/row-binding';
import type { Value } from '../../game/resources/rows';
import { collectionRecipes, type CollectionAssemblyVisit, type CollectionFitting, type CollectionProduct, type ResultLabel, type ResultManifest } from '../../game/resources/collection-assembly';

export { roofWidth };
export type Programs = Partial<Record<Operation, Grid>>;
export type Binding = 'writer' | 'reader' | 'cache' | 'chat' | 'index' | 'object' | 'headline-replica' | 'headline-primary'
	| 'root-table' | 'related-table';
export const bindingNames = {
	writer: 'Primary', reader: 'Replica', cache: 'Redis', chat: 'Live inbox', index: 'Index', object: 'Object store',
	'headline-replica': 'Headline replica', 'headline-primary': 'Headline primary',
	'root-table': 'Plans', 'related-table': 'Engines',
} satisfies Record<Binding, string>;

export function readsHeadline(binding: string | undefined) {
	return binding === 'headline-replica' || binding === 'headline-primary';
}

export function collectionCallKind(binding: string | undefined) {
	if (readsHeadline(binding)) return 'headline';
	if (binding === 'chat' || binding === 'writer' || binding === 'reader') return 'post-page';
}

export function bindingRole(binding: Binding): Role {
	if (binding === 'headline-replica') return 'reader';
	if (binding === 'headline-primary' || binding === 'root-table' || binding === 'related-table') return 'writer';
	return binding;
}

export function rowSide(binding: string | undefined) {
	if (binding === 'root-table') return 'root';
	if (binding === 'related-table') return 'related';
}

/** Only expose compatible public RPCs. No route can turn a read into a write or bypass authorization. */
export function bindings(op: Operation, route: AppRoute): readonly Binding[] {
	op = canonicalEndpoint(op);
	if (route.access || op === 'private-report') return [];
	if (op === 'read') return ['cache', 'writer', 'reader'];
	if (op === 'linked-read') return ['root-table', 'related-table'];
	if (op === 'linked-write') return ['root-table', 'related-table'];
	if (op === 'feed') return ['chat', 'writer', 'reader', 'headline-replica', 'headline-primary'];
	return (Object.keys(bindingNames) as Binding[]).filter(role => role === route.role);
}

export function canRouteRefusal(op: Operation) {
	return canonicalEndpoint(op) === 'read' || op === 'linked-read' || servesPosts(op);
}

/** Only operations with a primary SQL commit can choose its receipt boundary. */
export function canSetWriteAck(op: Operation, source?: string) {
	return (rowSide(source) !== undefined && op === 'linked-write') || source === 'writer' && (op === 'publish' || op === 'message' || op === 'location' ||
		op === 'shorten' || op === 'checkout');
}

/** These programmable SQL reads can be abandoned without cancelling a
 * store-side mutation or a separately managed response stream. */
export function canLimitRead(op: Operation, source?: string) {
	return (servesPosts(op) || canonicalEndpoint(op) === 'read') &&
		(source === 'writer' || source === 'reader' || readsHeadline(source));
}

export function namedCallLead(op: Operation, source: string | undefined, target: string | undefined, personalFeed: boolean) {
	return canLimitRead(op, source) || (servesPosts(op) && personalFeed && source === 'chat') ? target : undefined;
}

export function canReplyEmpty(op: Operation) {
	return servesPosts(op);
}

export function canSplitRoof(op: Operation) {
	return canonicalEndpoint(op) === 'read' || servesPosts(op);
}

export function starterProgram(route: AppRoute, size = defaultRoof, operation?: Operation): Grid {
	if (operation === 'linked-read') {
		const grid = lookupGrid('root-table', undefined, false, size).slice();
		grid[0] = { ...grid[0]!, found: 0, miss: 0 };
		grid[size.width + 1] = { kind: 'pack', direction: 0 };
		return grid;
	}
	if (operation === 'linked-write') return lookupGrid('root-table', undefined, false, size);
	return lookupGrid(route.role, route.cache ? 'cache' : undefined, false, size);
}

/** Fit the supplied API on physical module sockets once. Edits, including an empty roof,
 * are then the authoritative program. Labels, workload and score never select a path. */
export function fitPrograms(unit: Unit, state: CityState) {
	if (unit.role !== 'app') return;
	const programs = unit.programs ??= {};
	for (const operation of publicOperations) {
		const route = appRoute(unit, state, operation);
		if (bindings(operation, route).length) programs[operation] ??= starterProgram(route, unit.roofSize, operation);
	}
	return programs;
}

export interface PreparedQuery {
	readonly binding?: RowBinding;
	readonly value?: Value;
	readonly input?: readonly (Value | null)[];
	readonly authors?: readonly string[];
}

export interface MachineRun {
	readonly grid: Grid;
	readonly width?: number;
	readonly pod: number;
	readonly trace: Trace;
	readonly visited: number[];
	readonly sources: readonly Binding[];
	readonly headlineMinimum?: number;
	prepared?: PreparedQuery;
	prefix?: Trace;
	branches?: { lane: number; arrivedAt: number; trace: Trace; failure?: string }[];
	join?: { socket: number; inputs: readonly Pick<Request, 'feedReply' | 'headlineReply'>[] };
	results?: ResultManifest;
	assembled?: CollectionProduct;
	active?: { source: Binding; depth: number; depart: number; arrive?: number; start?: number; end?: number;
		authors?: string[];
		target?: string; timeout?: { readonly ms: number; readonly target: string };
		refusal?: CallRefusal; lookup?: import('../../game/resources/module-grid').Call['lookup'];
		train?: import('../../game/resources/module-grid').TrainTrace };
	emptyReply?: true;
	value?: string;
	revision?: number;
	revisionKind?: 'headline';
	cpu: number;
	wait: number;
}

export interface RoofPort {
	extraWork?(block: Block): number;
	returnedRows?: number;
	headlineRequested?: boolean;
	schedule(end: number): void;
	prepareReply?(step: Step): void;
	prepare?(block: Block): PreparedQuery | undefined;
	send(binding: Binding, prepared?: PreparedQuery): void;
	pack(): { value: string; rows: number } | undefined;
	assemble(fitting: CollectionFitting, label?: ResultLabel): CollectionAssemblyVisit;
	park(index: number, kind: 'pack' | 'merge'): boolean;
	split(paths: Exclude<ReturnType<typeof splitPaths>, string>): void;
	reply(empty?: true): void;
	fail(reason: string): void;
}

/** The long-running engine checkpoints plain events. The same contacts, durations,
 * filters and fork geometry as gridHost are resumed by the city's next event.
 * A host releases the Pod CPU during a remote call. */
export function admitProgram(r: Request, unit: Unit, grid: Grid, state: CityState, at: number, port: RoofPort) {
	if (unit.roofRepairs?.includes(canonicalEndpoint(r.operation))) return port.fail('Refit the saved roof before running this handler.');
	const pool = state.fleets[unit.id];
	let next: Copy | undefined;
	for (const copy of pool.copies) {
		if (copy.phase !== 'ready') continue;
		if (!next || (copy.availableAt ?? 0) < (next.availableAt ?? 0)) next = copy;
	}
	if (!next) return port.fail('No ready Pod.');
	const { width, height } = unit.roofSize ?? defaultRoof;
	if (grid.length !== width * height || !tileOwners(grid, width)) return port.fail('Call lifts need three free rim tiles.');
	const run: MachineRun = r.roof = {
		grid, width, pod: next.id, trace: {
			id: r.id, key: r.operation,
			stamp: r.linked ? (r.linked.offer.request.related.length ? 'related' : 'root')
				: r.mutation?.target === 'related' ? 'related' : r.mutation?.retention ?? r.operation, at, steps: [], end: at,
			minimumRevision: r.reader?.known?.revision,
		},
		headlineMinimum: r.reader?.knownHeadline?.revision,
		visited: [], sources: bindings(r.operation, appRoute(unit, state, r.operation)), cpu: 0, wait: 0,
	};
	const first = intakeIndex(grid);
	if (typeof first !== 'number') return stop(run, port, first);
	enterModule(run, next, first, at, port);
}

function stop(run: MachineRun, port: RoofPort, reason: Stop, detail?: string) {
	run.trace.stop = reason;
	const step = run.trace.steps.at(-1);
	const label = step ? 'Module ' + ((step.port ?? step.index) + 1) + ' · ' : '';
	port.fail(label + (detail ?? ({
		'packet-loss': 'The packet was lost on the fiber.',
		'no-input': 'Fit an Intake on the rim.',
		'multiple-inputs': 'Leave one Intake.',
		'unwired': 'The belt ends at an empty socket.',
		'backwards': 'The next module faces the wrong way.',
		'no-source': 'Bind Call to a compatible service.',
		'cycle': 'The belt loops back.',
		'no-value': 'Reply has no result.',
		'already-saved': 'A receipt cannot start another write.',
		'schema': 'The payload does not match this module.',
	} satisfies Record<Stop, string>)[reason]));
}

function reserve(run: MachineRun, copy: Copy, arrive: number, duration: number) {
	const start = Math.max(copy.availableAt ?? 0, arrive);
	copy.availableAt = start + duration;
	run.wait += start - arrive;
	run.cpu += duration;
	return start;
}

export function stopInstruction(run: MachineRun, at: number) {
	const step = run.trace.steps.at(-1);
	if (!step || run.trace.end <= at) return;
	const start = step.call?.resume ?? step.start;
	const arrival = step.call?.returned ?? step.arrive;
	run.cpu -= Math.max(0, (step.blockedAt ?? step.end) - Math.max(start, at));
	const stoppedStart = Math.max(arrival, Math.min(start, at));
	run.wait -= start - stoppedStart;
	if (step.call) step.call.resume = stoppedStart;
	else step.start = stoppedStart;
	run.trace.end = step.end = Math.max(arrival, at);
}

export function enterModule(run: MachineRun, copy: Copy, index: number, arrive: number, port: RoofPort) {
	const block = run.grid[index]!;
	if ((block.kind === 'pack' && !block.assembly || block.kind === 'merge') && port.park(index, block.kind)) return;
	if (block.kind === 'merge') {
		const step: Step = { index, arrive, start: arrive, end: arrive };
		run.trace.steps.push(step);
		run.trace.end = arrive;
		if (run.join?.socket !== index) return stop(run, port, 'schema', 'Merge needs both lanes from a Splitter.');
		step.merge = { received: 2, total: 2 };
		run.visited.push(index);
		return leaveModule(run, copy, step, block.direction, arrive, port);
	}
	const duration = moduleDuration(block.kind) + (port.extraWork?.(block) ?? 0);
	const start = reserve(run, copy, arrive, duration);
	const end = start + duration;
	run.visited.push(index);
	const step: Step = { index, arrive, start, end };
	const minimum = run.revisionKind === 'headline' ? run.headlineMinimum : run.trace.minimumRevision;
	routeStep(step, block, run.trace.stamp, run.value, block.condition === 'known-revision' && run.value !== undefined
		? { minimum, returned: run.revision } : undefined, port.returnedRows, port.headlineRequested);
	if (step.revisionCheck && run.revisionKind) step.revisionKind = run.revisionKind;
	run.trace.steps.push(step);
	run.trace.end = end;
	if (block.kind === 'reply') port.prepareReply?.(step);
	port.schedule(step.end);
}

export function completeCall(run: MachineRun, copy: Copy, at: number, value: string | undefined, port: RoofPort,
	revision?: number, cargo?: string, stamp?: { label: ResultLabel; error?: string }) {
	const flight = run.active!;
	const step = run.trace.steps.at(-1)!;
	const block = run.grid[step.index]!;
	const found = value !== undefined && !flight.refusal && !flight.timeout;
	step.out = opposite[block.direction];
	step.port = returnTile(step.index, block.direction, exitFor(block, found), run.width ?? roofWidth);
	const resume = reserve(run, copy, at, returnDuration());
	const cleared = flight.train?.cars.reduce((end, car) => Math.max(end, car.beltEnd ?? 0), 0) ?? 0;
	step.call = {
		id: run.trace.id, source: flight.source, depart: flight.depart, arrive: flight.arrive ?? at,
		start: flight.start ?? flight.arrive ?? at, end: flight.end ?? flight.arrive ?? at,
		returned: at, liftAt: at, resume, value, found, revision,
		...(cargo && { cargo }),
		...(stamp && (stamp.error ? { resultLabelError: stamp.error } : { resultLabel: stamp.label })),
		...(flight.refusal && { refusal: flight.refusal }),
		...(flight.timeout && { timeout: flight.timeout }),
		...(flight.target && { target: flight.target }),
		...(flight.lookup && { lookup: flight.lookup }),
		...(flight.train && { train: flight.train }),
	};
	delete step.unanswered;
	run.value = value;
	run.revision = revision;
	run.revisionKind = readsHeadline(flight.source) ? 'headline' : undefined;
	run.active = undefined;
	run.trace.end = step.end = Math.max(resume + returnDuration(), cleared);
	port.schedule(step.end);
}

function leaveModule(run: MachineRun, copy: Copy, step: Step, out: Direction, at: number, port: RoofPort) {
	step.out = step.port === undefined ? out : opposite[run.grid[step.index]!.direction];
	const target = nextModule(run.grid, run.width ?? roofWidth, step.index, out, run.visited);
	if (typeof target !== 'number') return stop(run, port, target);
	enterModule(run, copy, target, at, port);
}

export function finishInstruction(run: MachineRun, copy: Copy, at: number, depth: number, port: RoofPort) {
	const step = run.trace.steps.at(-1)!;
	const block = run.grid[step.index]!;
	let out: Direction;
	switch (block.kind) {
		case 'query':
			run.prepared = port.prepare?.(block);
			out = block.direction;
			break;
		case 'in':
		case 'turn':
			out = step.out!;
			break;
		case 'filter':
		case 'splitter': {
			if (!isSplitter(block)) {
				out = step.out!;
				break;
			}
			const paths = splitPaths(run.grid, run.width ?? roofWidth, step.index, run.visited);
			if (typeof paths === 'string') return stop(run, port, paths, 'Connect both outlets of the Splitter.');
			return port.split(paths);
		}
		case 'pack': {
			const fitting = block.assembly;
			if (fitting) {
				const visit = step.assembly = port.assemble(fitting, block.resultLabel);
				const received = visit.slots.filter(slot => slot.status === 'accepted').length;
				const total = collectionRecipes[visit.recipe].slots.filter(slot =>
					!slot.optional || fitting.inputs[slot.key] !== undefined).length;
				const value = visit.output && (visit.output.kind === 'briefing' ? 'briefing' : String(visit.output.posts.length));
				const cargo = 'feed page';
				step.pack = { received, total, strokes: value === undefined ? 0 : 1, products: value === undefined ? [] : [cargo] };
				if (value === undefined) return stop(run, port, 'schema', visit.error);
				run.prepared = undefined;
				step.packed = cargo;
				run.value = value;
				out = step.out = block.direction;
				break;
			}
			const product = port.pack();
			if (!product) return stop(run, port, 'schema', 'Pack is missing a required result.');
			run.prepared = undefined;
			step.packed = run.value = product.value;
			step.pack = { received: product.rows, total: product.rows, strokes: 1, products: [product.value] };
			out = step.out = block.direction;
			break;
		}
		case 'read': {
			if (step.call) {
				if (step.call.resultLabelError) return stop(run, port, 'schema', step.call.resultLabelError);
				out = exitFor(block, !!step.call.found);
				break;
			}
			const source = run.sources.find(role => role === block.source);
			if (!source) return stop(run, port, 'no-source');
			if (run.value !== undefined && run.sources.length === 1) return stop(run, port, 'already-saved');
			run.active = { source, depth, depart: at };
			step.unanswered = { source, depart: at, arrive: at };
			const prepared = run.prepared;
			run.prepared = undefined;
			return port.send(source, prepared);
		}
		case 'reply':
			if (run.value === undefined) return stop(run, port, 'no-value');
			run.trace.value = run.value;
			return port.reply();
		case 'empty':
			return port.reply(true);
		default:
			return stop(run, port, 'schema');
	}
	leaveModule(run, copy, step, out, at, port);
}
