import { coupling, exitFor, intakeIndex, isRouter, isSplitter, neighbor, opposite, returnTile, tileOwners,
	type Block, type Direction, type Grid } from './module-grid';
import type { RoofSize } from './node-program';

export function inlineQuery(block: Block | null | undefined) {
	return block?.kind === 'read' && (block.lookup !== undefined || block.query !== undefined || block.audienceAbove !== undefined);
}

interface Lead {
	from: number;
	to: number;
	out: Direction;
}

function outlets(block: Block) {
	if (isRouter(block)) return new Set([exitFor(block, true), exitFor(block, false)]);
	return block.kind === 'reply' || block.kind === 'empty' ? [] : [block.direction];
}

function leads(grid: Grid, width: number) {
	const result: Lead[] = [];
	for (const [index, block] of grid.entries()) {
		if (!block) continue;
		for (const out of outlets(block)) {
			const to = coupling(grid, width, index, out);
			if (typeof to !== 'number') continue;
			result.push({ from: block.kind === 'read' ? returnTile(index, block.direction, out, width) : index,
				to, out: block.kind === 'read' ? opposite[block.direction] : out });
		}
	}
	return result;
}

function reachablePacks(grid: Grid, width: number, todo: number[]) {
	const first = new Set<number>();
	const visited = new Set<number>();
	while (todo.length) {
		const index = todo.pop()!;
		if (visited.has(index)) continue;
		visited.add(index);
		const block = grid[index];
		if (!block || block.kind === 'merge' || isSplitter(block)) continue;
		if (block.kind === 'pack') { first.add(index); continue; }
		for (const out of outlets(block)) {
			const next = coupling(grid, width, index, out);
			if (typeof next === 'number') todo.push(next);
		}
	}
	return first;
}

function rendezvous(grid: Grid, width: number) {
	const lanes: number[] = [];
	for (const [index, block] of grid.entries()) {
		if (!block || !isSplitter(block)) continue;
		for (const out of outlets(block)) {
			const next = coupling(grid, width, index, out);
			if (typeof next === 'number') lanes.push(next);
		}
	}
	return reachablePacks(grid, width, lanes).values().next().value;
}

export function needsRoofUpgrade(grid: Grid, width: number) {
	return grid.some(inlineQuery) || grid.some(block => block?.split) || rendezvous(grid, width) !== undefined;
}

interface Cut {
	axis: keyof RoofSize;
	at: number;
}

function across(from: number, to: number, width: number): Cut {
	const x = from % width, next = to % width;
	return x !== next ? { axis: 'width', at: Math.max(x, next) }
		: { axis: 'height', at: Math.max(Math.floor(from / width), Math.floor(to / width)) };
}

/** Preserve every fitted socket and every connected belt crossing the inserted strip. */
function insertStrip(grid: Grid, size: RoofSize, next: RoofSize, cut: Cut) {
	const map = (index: number) => {
		let x = index % size.width, y = Math.floor(index / size.width);
		if (cut.axis === 'width' && x >= cut.at) x++;
		if (cut.axis === 'height' && y >= cut.at) y++;
		return y * next.width + x;
	};
	const cells: (Block | null)[] = Array(next.width * next.height).fill(null);
	grid.forEach((block, index) => cells[map(index)] = block);
	const before = tileOwners(grid, size.width);
	const after = tileOwners(cells, next.width);
	if (!before || !after || before.some((owner, index) => owner !== index && after[map(index)] !== map(owner))) return;
	for (const { from, to, out } of leads(grid, size.width)) {
		const socket = neighbor(map(from), out, next.width, cells.length);
		if (socket === map(to)) continue;
		if (socket < 0 || cells[socket] || after[socket] !== socket ||
			neighbor(socket, out, next.width, cells.length) !== map(to)) return;
		cells[socket] = { kind: 'turn', direction: out };
	}
	return cells;
}

export function upgradePrograms<K extends string>(
	programs: Partial<Record<K, Grid>>, initial: RoofSize, fits: (size: RoofSize) => boolean,
) {
	let size = initial;
	let result = { ...programs };
	const blocked: K[] = [];
	for (const name of Object.keys(programs) as K[]) {
		if (!needsRoofUpgrade(result[name]!, size.width)) continue;
		const priorPrograms = result;
		const priorSize = size;
		let cells = result[name]!.map(block => {
			if (!block?.split) return block;
			const { direction, found, miss } = block;
			return { kind: 'splitter' as const, direction, found, miss };
		});
		const insert = (cut: Cut) => {
			const next = { ...size, [cut.axis]: size[cut.axis] + 1 };
			if (!fits(next)) return;
			const shifted = { ...result };
			for (const key of Object.keys(result) as K[]) {
				const stripe = insertStrip(key === name ? cells : result[key]!, size, next, cut);
				if (!stripe) return;
				shifted[key] = stripe;
			}
			result = shifted;
			size = next;
			cells = result[name]!.slice();
			return true;
		};
		for (;;) {
			const send = cells.findIndex(inlineQuery);
			if (send === -1) break;
			const call = cells[send]!;
			const input = neighbor(send, opposite[call.direction], size.width, cells.length);
			const owners = tileOwners(cells, size.width);
			if (!owners || input < 0) break;
			const belt = cells[input];
			if (owners[input] !== input || (belt && (belt.kind !== 'turn' || belt.direction !== call.direction))) {
				if (!insert(across(send, input, size.width))) break;
				continue;
			}
			const { lookup, query, audienceAbove, ...clean } = call;
			cells[input] = { kind: 'query', direction: call.direction, lookup, query, audienceAbove };
			cells[send] = clean;
		}
		for (;;) {
			const index = rendezvous(cells, size.width);
			if (index === undefined) break;
			const entry = intakeIndex(cells);
			if (typeof entry === 'number' && reachablePacks(cells, size.width, [entry]).has(index)) break;
			const pack = cells[index]!;
			const to = neighbor(index, pack.direction, size.width, cells.length);
			const owners = tileOwners(cells, size.width);
			if (!owners || to < 0) break;
			const next = cells[to];
			const exclusive = !leads(cells, size.width).some(lead => lead.to === to && lead.from !== index);
			if (owners[to] === to && exclusive && (!next || next.kind === 'turn')) {
				cells[index] = { kind: 'merge', direction: pack.direction };
				cells[to] = { ...pack, direction: next?.direction ?? pack.direction };
				continue;
			}
			if (exclusive && (next?.kind === 'reply' || next?.kind === 'empty')) {
				const direction = ([pack.direction, 0, 1, 2, 3] as const).find(dir => {
					const at = neighbor(to, dir, size.width, cells.length);
					return at >= 0 && owners[at] === at && !cells[at];
				});
				if (direction !== undefined) {
					cells[neighbor(to, direction, size.width, cells.length)] = next;
					cells[to] = { ...pack, direction };
					cells[index] = { kind: 'merge', direction: pack.direction };
					continue;
				}
			}
			if (!insert(across(index, to, size.width))) break;
		}
		if (needsRoofUpgrade(cells, size.width)) {
			result = priorPrograms;
			size = priorSize;
			blocked.push(name);
		} else result = { ...result, [name]: cells };
	}
	return { programs: result, size, blocked };
}
