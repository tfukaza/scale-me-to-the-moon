import { coupling, exitFor, intakeIndex, tileOwners, type Block, type Direction, type Grid, type Trace } from '../../game/resources/module-grid';
import type { Receipt } from './types';

type Tool = 'filter' | 'assemble' | 'clone' | 'empty';
type Output = 'reply' | 'peer' | 'open';
export interface ServiceLane {
	tool: Tool;
	output: Output;
}
type Lanes = readonly [ServiceLane, ServiceLane];
type Cells = (Block | null)[];
type Contact = number | 'open' | 'reply';

/** These installations have fixed intake wiring. Resolve the same exit
 * and touching edges as a free-form program. A broken return never replies. */
function contact(grid: Grid, index: number, hit: boolean): Contact {
	const block = grid[index];
	if (!block) return 'open';
	const direction = block.kind === 'read' || block.kind === 'filter' ? exitFor(block, hit) : block.direction;
	const next = coupling(grid, 4, index, direction);
	if (typeof next !== 'number') return 'open';
	return grid[next]?.kind === 'reply' ? 'reply' : next;
}
function checked(grid: Cells, cpus: readonly number[]) {
	if (typeof intakeIndex(grid) !== 'number' || !tileOwners(grid, 4)) throw Error('Invalid service roof');
	return { grid, cpus };
}
type Installation = ReturnType<typeof checked>;
const reply: Block = { kind: 'reply', direction: 0 };

/** One admission splitter feeds both processors. The bottom processor
 * accepts either a second ticket or the first processor's matched rows.
 * Their elbow is a single socket, so facing outputs cannot form a loop. */
export function processingRoof(lanes: Lanes) {
	const grid: Cells = Array(16).fill(null);
	const cpus = [6, 9];
	grid[1] = { kind: 'in', direction: 1 };
	grid[5] = { kind: 'filter', direction: 1, found: 0, miss: 1 };
	for (const [i, { tool, output }] of lanes.entries()) {
		if (tool === 'empty') continue;
		const direction: Direction = i ? 1 : 0;
		const out: Direction = output === 'peer' ? i ? 0 : 1 : direction;
		grid[cpus[i]] = tool === 'filter'
			? { kind: 'filter', direction, found: out, miss: out }
			: { kind: 'pack', direction: out };
		if (output === 'reply') grid[i ? 13 : 7] = reply;
		if (output === 'peer' && lanes[1 - i].output !== 'peer')
			grid[10] = { kind: 'turn', direction: i ? 3 : 2 };
	}
	const slots = cpus.map((_, lane) => {
		const input = contact(grid, 5, lane === 0);
		if (typeof input !== 'number') return;
		return grid[input]?.kind === 'filter' ? 'filter' : 'assemble';
	});
	const forward = (cpu: number, found: boolean): Contact => {
		const exit = contact(grid, cpus[cpu], found);
		if (exit !== 10) return exit;
		const dest = contact(grid, exit, found);
		return typeof dest === 'number' ? cpus.indexOf(dest) : 'open';
	};
	return { ...checked(grid, cpus), slots, forward };
}

/** Compile saved-answer lookups and list readers. The rim Call really
 * queries the selected store. A full/hit response and a miss can take
 * different routes. The storage operation owns the response timing. */
export function lookupRoof(lanes: Lanes, source: 'cache' | 'storage') {
	const grid: Cells = Array(16).fill(null);
	const cpu = (tool: Tool) => {
		const connected = lanes.findIndex(lane => lane.tool === tool && lane.output === 'reply');
		return connected >= 0 ? connected : lanes.findIndex(lane => lane.tool === tool);
	};
	const filter = cpu('filter'), clone = cpu('clone');
	const cpus = [-1, -1];
	const filterFirst = filter >= 0 && clone >= 0 && lanes[filter].output === 'peer';
	const cloneFirst = filter >= 0 && clone >= 0 && lanes[clone].output === 'peer';
	const stop = (index: number, i: number) => {
		if (lanes[i].output === 'reply') grid[index] = reply;
	};
	if (clone >= 0) {
		cpus[clone] = 0;
		grid[0] = { kind: 'read', direction: 3, source };
		stop(5, clone);
		stop(6, clone);
	}
	if (filterFirst) {
		grid[8] = { kind: 'in', direction: 3 };
		cpus[filter] = 4;
		// Permission succeeds on a match. A full tray, conversely, stops here.
		const permission = source === 'cache';
		grid[4] = { kind: 'filter', direction: 3, found: permission ? 3 : 0, miss: permission ? 0 : 3 };
		grid[5] = reply;
	} else if (cloneFirst) {
		grid[4] = { kind: 'in', direction: 3 };
		grid[5] = reply;
		cpus[filter] = 6;
		grid[6] = { kind: 'filter', direction: 1, found: 1, miss: 1 };
		stop(10, filter);
	} else if (clone >= 0 && filter >= 0) {
		grid[12] = { kind: 'in', direction: 3 };
		grid[8] = { kind: 'filter', direction: 3, found: 3, miss: 0 };
		grid[4] = { kind: 'turn', direction: 3 };
		cpus[filter] = 9;
		grid[9] = { kind: 'filter', direction: 0, found: 0, miss: 0 };
		stop(10, filter);
	} else if (clone >= 0) grid[4] = { kind: 'in', direction: 3 };
	else {
		grid[4] = { kind: 'in', direction: 0 };
		if (filter >= 0) {
			cpus[filter] = 5;
			grid[5] = { kind: 'filter', direction: 0, found: 0, miss: 0 };
			stop(6, filter);
		}
	}
	const head: 'filter' | 'clone' | undefined = filterFirst ? 'filter' : cloneFirst ? 'clone' : undefined;
	const through = filterFirst ? contact(grid, cpus[filter], source === 'cache') === cpus[clone]
		: cloneFirst && contact(grid, cpus[clone], false) === cpus[filter];
	const connected = cpus.map((cell, i) => {
		if (cell < 0) return false;
		if (lanes[i].output === 'peer') return through && head === lanes[i].tool;
		return contact(grid, cell, true) === 'reply' && contact(grid, cell, false) === 'reply';
	});
	const chain: 'filter' | 'clone' | undefined = through ? head : undefined;
	return { ...checked(grid, cpus), chain, connected };
}

/** Project only real CPU intervals. Storage waits are not processor work. */
export function installedLanes(receipt: Receipt, pad: number, { grid, cpus }: Installation) {
	const traces: Trace[] = [];
	const slot = (source: 'filter' | 'clone' | undefined) =>
		cpus.findIndex(cell => grid[cell]?.kind === (source === 'clone' ? 'read' : 'filter'));
	for (const mark of receipt.marks) {
		const work = (lane: number, start: number, end: number, arrive = start) => {
			if (lane < 0 || !grid[cpus[lane]] || end <= start) return;
			traces.push({ id: traces.length, at: arrive, end, key: String(mark.key),
				steps: [{ index: cpus[lane], arrive, start, end }] });
		};
		if (mark.pad === pad && mark.op === 'work') {
			if (mark.cpu !== undefined && mark.until !== undefined)
				work(mark.cpu % cpus.length, mark.at, mark.until);
			if (mark.accessPath && mark.localWork) {
				for (const [i, span] of mark.localWork.entries()) {
					const via = i ? mark.accessPath.next : mark.accessPath.first;
					work(slot(via), span.start, span.end);
				}
			}
		}
		if (mark.readerWork) for (const span of mark.readerWork)
			work(slot(span.source), span.start, span.end, span.arrive);
	}
	return { pad, grid, width: 4, traces };
}

const standardRoof = processingRoof([{ tool: 'assemble', output: 'reply' }, { tool: 'assemble', output: 'reply' }]);
/** The two-CPU program a Node.js host shows when it has no editable roof. */
export const standardHost = { grid: standardRoof.grid, width: 4, traces: [] };
const standardHosts = new WeakMap<Receipt, Map<number, ReturnType<typeof installedLanes>>>();
/** Every Node.js host stands on the module platform. A host without an
 * editable roof shows the standard two-CPU program and its measured work. */
export function standardProgram(receipt: Receipt, pad: number) {
	let hosts = standardHosts.get(receipt);
	if (!hosts) standardHosts.set(receipt, hosts = new Map());
	let program = hosts.get(pad);
	if (!program) hosts.set(pad, program = installedLanes(receipt, pad, standardRoof));
	return program;
}
